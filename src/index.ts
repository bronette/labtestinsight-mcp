#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { PriceIndexClient } from "./client.js";
import {
  compareLabCart,
  getLabTestPrices,
  listLabProviders,
  searchLabTests,
} from "./tools.js";

const client = new PriceIndexClient();

const server = new McpServer({
  name: "labtestinsight-mcp",
  version: "1.0.0",
});

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

server.registerTool(
  "search_lab_tests",
  {
    title: "Search Self-Pay Lab Tests",
    description:
      "Search the LabTestInsight Direct-to-Consumer Lab Test Cash Price Index (59+ self-pay Quest/Labcorp tests) by test name, biomarker, or alias (e.g. 'a1c', 'thyroid', 'testosterone', 'apob', 'std', 'cbc'). Returns verified cash ranges, all-in checkout ranges (with mandatory per-order fees), lowest provider, and canonical LabTestInsight URLs.",
    inputSchema: {
      query: z
        .string()
        .optional()
        .default("")
        .describe("Keyword, biomarker, or test slug (leave empty to browse all tracked tests)."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(60)
        .optional()
        .default(15)
        .describe("Maximum number of tests to return (1-60, default 15)."),
      tier: z
        .enum(["all", "core_price_index", "specialty_guide"])
        .optional()
        .default("all")
        .describe("Filter by dataset tier: all, core_price_index (25 core tests), or specialty_guide."),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async ({ query, limit, tier }) => {
    const dataset = await client.getDataset();
    const out = searchLabTests(dataset, query, limit, tier);
    return {
      content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
    };
  },
);

server.registerTool(
  "get_lab_test_prices",
  {
    title: "Get Lab Test Prices Across Providers",
    description:
      "Get verified cash prices, disclosed per-order fees ($0-$12.95), and all-in checkout totals for a specific self-pay lab test across every tracked Quest/Labcorp direct-pay provider, ranked lowest checkout total first with dates recorded, source URLs, and affiliate disclosures.",
    inputSchema: {
      test: z
        .string()
        .min(1)
        .describe("Lab test slug (e.g. 'cbc-test', 'hemoglobin-a1c', 'testosterone-total') or search term (e.g. 'vitamin d')."),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async ({ test }) => {
    const dataset = await client.getDataset();
    const out = getLabTestPrices(dataset, test);
    return {
      content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
    };
  },
);

server.registerTool(
  "compare_lab_cart",
  {
    title: "Compare Multi-Test Lab Cart Totals",
    description:
      "Compare combined checkout totals for a multi-test self-pay bloodwork cart (2+ tests) across direct-to-consumer Quest/Labcorp providers, applying each provider's mandatory per-order fee ONCE per order. Separates full-coverage providers (covering every requested test) from partial-coverage providers.",
    inputSchema: {
      tests: z
        .array(z.string().min(1))
        .min(1)
        .max(25)
        .describe("List of lab test slugs or search terms, e.g. ['cbc-test', 'cmp-test', 'lipid-panel', 'hemoglobin-a1c', 'tsh-test']."),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async ({ tests }) => {
    const dataset = await client.getDataset();
    const out = compareLabCart(dataset, tests);
    return {
      content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
    };
  },
);

server.registerTool(
  "list_lab_providers",
  {
    title: "List Direct-to-Consumer Lab Providers & Fees",
    description:
      "List all tracked self-pay Quest/Labcorp lab testing providers in the LabTestInsight Price Index, including mandatory per-order checkout/physician/draw fees, number of tests tracked, review URLs, and affiliate disclosures.",
    inputSchema: {},
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async () => {
    const dataset = await client.getDataset();
    const out = listLabProviders(dataset);
    return {
      content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
    };
  },
);

server.registerTool(
  "get_dataset_info",
  {
    title: "Get LabTestInsight Price Index Metadata & Methodology",
    description:
      "Get dataset version, audit dates, total test/record counts, CC BY 4.0 license and attribution terms, methodology notes, and official LabTestInsight URLs (Price Index, CSV, JSON API, Multi-Test Calculator, State Availability Guide).",
    inputSchema: {},
    annotations: READ_ONLY_ANNOTATIONS,
  },
  async () => {
    const dataset = await client.getDataset();
    const out = {
      dataset_name: dataset.dataset_name,
      version: dataset.version,
      core_index_date: dataset.core_index_date,
      supplemental_guides_date: dataset.supplemental_guides_date,
      license: dataset.license,
      attribution_required: dataset.attribution_required,
      summary: dataset.summary,
      urls: dataset.urls,
      methodology: dataset.methodology,
    };
    return {
      content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
    };
  },
);

server.registerResource(
  "price-index-summary",
  "labtestinsight://price-index",
  {
    title: "LabTestInsight Price Index Summary",
    description: "Dataset overview, audit dates, methodology, and all tracked self-pay lab test price ranges.",
    mimeType: "application/json",
  },
  async (uri) => {
    const dataset = await client.getDataset();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              dataset_name: dataset.dataset_name,
              version: dataset.version,
              license: dataset.license,
              attribution_required: dataset.attribution_required,
              summary: dataset.summary,
              urls: dataset.urls,
              tests: searchLabTests(dataset, "", 60).results,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.registerResource(
  "providers-directory",
  "labtestinsight://providers",
  {
    title: "Direct-to-Consumer Lab Providers & Per-Order Fees",
    description: "All tracked self-pay lab providers, disclosed per-order fees, review links, and affiliate status.",
    mimeType: "application/json",
  },
  async (uri) => {
    const dataset = await client.getDataset();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(listLabProviders(dataset), null, 2),
        },
      ],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("labtestinsight-mcp fatal error:", err);
  process.exit(1);
});
