import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";
import { PriceIndexClient } from "../dist/client.js";
import {
  compareLabCart,
  getLabTestPrices,
  listLabProviders,
  searchLabTests,
} from "../dist/tools.js";

const LOCAL_JSON = resolve(import.meta.dirname, "fixtures/price-index.json");

test("searchLabTests matches synonyms and ranks exact slugs first", async () => {
  const client = new PriceIndexClient(LOCAL_JSON);
  const ds = await client.getDataset();

  const a1c = searchLabTests(ds, "a1c", 5);
  assert.ok(a1c.total_matches >= 1);
  assert.equal(a1c.results[0].slug, "hemoglobin-a1c");

  const all = searchLabTests(ds, "", 100);
  assert.equal(all.results.length, ds.summary.total_tests);
});

test("getLabTestPrices ranks offers monotonically by checkout total", async () => {
  const client = new PriceIndexClient(LOCAL_JSON);
  const ds = await client.getDataset();

  const res = getLabTestPrices(ds, "cbc-test");
  assert.equal(res.found, true);
  if (!res.found) return;
  assert.ok(res.offers_ranked_by_checkout_total.length >= 5);

  let prev = -1;
  for (const offer of res.offers_ranked_by_checkout_total) {
    if (offer.checkout_total_usd !== null) {
      assert.ok(offer.checkout_total_usd >= prev, `non-monotonic: ${offer.checkout_total_usd} < ${prev}`);
      prev = offer.checkout_total_usd;
    }
  }
});

test("compareLabCart applies per-order fee ONCE across multi-test baskets", async () => {
  const client = new PriceIndexClient(LOCAL_JSON);
  const ds = await client.getDataset();

  const cart = compareLabCart(ds, ["cbc-test", "cmp-test", "lipid-panel", "hemoglobin-a1c", "tsh-test"]);
  assert.equal(cart.ok, true);
  if (!cart.ok) return;
  assert.equal(cart.resolved_tests.length, 5);
  assert.ok(cart.full_coverage_providers.length >= 4);

  for (const row of cart.full_coverage_providers) {
    if (row.per_order_fee_usd !== null && row.cart_checkout_total_usd !== null) {
      const expected = Math.round((row.subtotal_cash_usd + row.per_order_fee_usd) * 100) / 100;
      assert.equal(row.cart_checkout_total_usd, expected);
    }
  }
});

test("listLabProviders returns all tracked providers with disclosed fee notes", async () => {
  const client = new PriceIndexClient(LOCAL_JSON);
  const ds = await client.getDataset();
  const out = listLabProviders(ds);
  assert.equal(out.total_providers, ds.summary.total_providers);
  assert.ok(out.providers.some((p) => p.slug === "healthlabs" && p.per_order_fee_usd === 0));
  assert.ok(out.providers.some((p) => p.slug === "caladx" && p.per_order_fee_usd === 0 && p.affiliate_partner === true));
  assert.ok(out.providers.some((p) => p.slug === "justlabs" && p.per_order_fee_usd === 18 && p.affiliate_partner === true));
  for (const p of out.providers) {
    if (p.order_storefront_url && p.order_storefront_url.includes("/go/")) {
      assert.ok(p.order_storefront_url.includes("src=mcp"), `missing src=mcp on ${p.slug}: ${p.order_storefront_url}`);
    }
  }
});

test("stdio MCP server responds to initialize, tools/list, and tools/call", async () => {
  const serverPath = resolve(import.meta.dirname, "../dist/index.js");
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, LABTESTINSIGHT_API_URL: LOCAL_JSON },
    stdio: ["pipe", "pipe", "pipe"],
  });

  const responses = [];
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim()) responses.push(JSON.parse(line));
    }
  });

  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test-harness", version: "1.0.0" },
    },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_lab_test_prices", arguments: { test: "hemoglobin-a1c" } },
  });

  await new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error("MCP server timeout")), 5000);
    const poll = setInterval(() => {
      if (responses.length >= 3) {
        clearTimeout(timer);
        clearInterval(poll);
        resolvePromise(undefined);
      }
    }, 30);
  });

  child.kill();

  const initResp = responses.find((r) => r.id === 1);
  assert.equal(initResp.result.serverInfo.name, "labtestinsight-mcp");

  const listResp = responses.find((r) => r.id === 2);
  const toolNames = listResp.result.tools.map((t) => t.name).sort();
  assert.deepEqual(toolNames, [
    "compare_lab_cart",
    "get_dataset_info",
    "get_lab_test_prices",
    "list_lab_providers",
    "search_lab_tests",
  ]);

  const callResp = responses.find((r) => r.id === 3);
  const payload = JSON.parse(callResp.result.content[0].text);
  assert.equal(payload.found, true);
  assert.equal(payload.slug, "hemoglobin-a1c");
  assert.ok(payload.offers_ranked_by_checkout_total.length >= 5);
  assert.ok(payload.offers_ranked_by_checkout_total.some((o) => o.provider === "caladx" && o.checkout_total_usd === 19));
  for (const o of payload.offers_ranked_by_checkout_total) {
    if (o.order_url && o.order_url.includes("/go/")) {
      assert.ok(o.order_url.includes("src=mcp"), `missing src=mcp on ${o.provider}: ${o.order_url}`);
    }
  }
});
