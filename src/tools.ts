import type { PriceIndexDataset, PriceOffer, TestRecord } from "./client.js";

const QUERY_SYNONYMS: Record<string, string[]> = {
  a1c: ["hemoglobin-a1c", "hba1c", "diabetes", "blood sugar"],
  hba1c: ["hemoglobin-a1c", "a1c"],
  cbc: ["cbc-test", "complete blood count"],
  cmp: ["cmp-test", "comprehensive metabolic", "liver", "kidney"],
  bmp: ["bmp-test", "basic metabolic"],
  lipid: ["lipid-panel", "cholesterol", "ldl", "hdl", "triglycerides"],
  cholesterol: ["lipid-panel", "apob", "lpa"],
  thyroid: ["tsh-test", "thyroid-panel", "free t4", "free t3"],
  tsh: ["tsh-test", "thyroid"],
  testosterone: ["testosterone-total", "testosterone-free-total", "trt"],
  trt: ["testosterone-total", "testosterone-free-total", "estradiol", "psa-test"],
  std: ["std-panel", "hiv", "herpes", "chlamydia", "gonorrhea", "syphilis"],
  sti: ["std-panel", "hiv", "herpes"],
  liver: ["hepatic", "cmp-test", "alt", "ast"],
  iron: ["ferritin-test", "iron"],
  ferritin: ["ferritin-test", "iron"],
  b12: ["vitamin-b12-test", "b12"],
  "vit d": ["vitamin-d-test", "vitamin d"],
  "vitamin d": ["vitamin-d-test"],
  crp: ["crp-hs", "hs-crp", "inflammation"],
  apob: ["apob", "apolipoprotein"],
  "lp(a)": ["lipoprotein-a", "lpa"],
  lpa: ["lipoprotein-a"],
  psa: ["psa-test", "prostate"],
  hcg: ["pregnancy", "hcg"],
  drug: ["drug-test", "urine drug", "hair follicle"],
  tb: ["tb-test", "quantiferon", "tuberculosis"],
  allergy: ["food-allergy", "allergy", "ige"],
  celiac: ["celiac-panel", "gluten"],
  lyme: ["lyme"],
  ana: ["ana", "autoimmune"],
  amh: ["amh", "ovarian", "fertility"],
  insulin: ["fasting-insulin", "insulin"],
  cortisol: ["cortisol"],
  titer: ["titer", "mmr", "varicella", "hepatitis"],
  urinalysis: ["urinalysis", "urine"],
};

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function expandTokens(query: string): string[] {
  const norm = normalize(query);
  const tokens = new Set<string>(norm.split(/\s+/).filter(Boolean));
  if (QUERY_SYNONYMS[norm]) {
    for (const syn of QUERY_SYNONYMS[norm]) {
      for (const t of normalize(syn).split(/\s+/)) tokens.add(t);
    }
  }
  for (const tok of [...tokens]) {
    if (QUERY_SYNONYMS[tok]) {
      for (const syn of QUERY_SYNONYMS[tok]) {
        for (const t of normalize(syn).split(/\s+/)) tokens.add(t);
      }
    }
  }
  return [...tokens];
}

function scoreTest(test: TestRecord, rawQuery: string, tokens: string[]): number {
  const qNorm = normalize(rawQuery);
  const slugNorm = normalize(test.slug);
  const nameNorm = normalize(test.name);
  const listedNames = Object.values(test.offers)
    .map((o) => normalize(o.product_name_as_listed))
    .join(" ");

  if (test.slug.toLowerCase() === rawQuery.trim().toLowerCase() || slugNorm === qNorm) return 1000;
  if (nameNorm === qNorm) return 900;

  let score = 0;
  if (slugNorm.includes(qNorm) && qNorm.length >= 2) score += 200;
  if (nameNorm.includes(qNorm) && qNorm.length >= 2) score += 180;

  let matchedTokens = 0;
  for (const tok of tokens) {
    if (tok.length < 2) continue;
    if (slugNorm.includes(tok)) {
      score += 45;
      matchedTokens++;
    } else if (nameNorm.includes(tok)) {
      score += 35;
      matchedTokens++;
    } else if (listedNames.includes(tok)) {
      score += 12;
      matchedTokens++;
    }
  }
  if (matchedTokens === 0 && score === 0) return 0;
  if (test.dataset_tier === "core_price_index") score += 5;
  return score;
}

export function resolveTest(dataset: PriceIndexDataset, slugOrQuery: string): TestRecord | null {
  const trimmed = slugOrQuery.trim().toLowerCase();
  if (dataset.tests[trimmed]) return dataset.tests[trimmed];
  const matches = searchLabTests(dataset, slugOrQuery, 1);
  if (matches.results.length === 0) return null;
  return dataset.tests[matches.results[0].slug] ?? null;
}

export function searchLabTests(
  dataset: PriceIndexDataset,
  query = "",
  limit = 15,
  tier: "all" | "core_price_index" | "specialty_guide" = "all",
) {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  let tests = Object.values(dataset.tests);
  if (tier !== "all") {
    tests = tests.filter((t) => t.dataset_tier === tier);
  }

  let ranked: TestRecord[];
  if (!query.trim()) {
    ranked = tests.sort((a, b) => {
      if (a.dataset_tier !== b.dataset_tier) {
        return a.dataset_tier === "core_price_index" ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  } else {
    const tokens = expandTokens(query);
    ranked = tests
      .map((t) => ({ test: t, score: scoreTest(t, query, tokens) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.test.name.localeCompare(b.test.name))
      .map((x) => x.test);
  }

  return {
    query: query.trim() || null,
    total_matches: ranked.length,
    dataset_version: dataset.version,
    attribution: dataset.attribution_required,
    results: ranked.slice(0, safeLimit).map((t) => ({
      slug: t.slug,
      name: t.name,
      dataset_tier: t.dataset_tier,
      providers_compared: Object.keys(t.offers).length,
      checkout_range_usd: t.price_range_checkout_usd.min !== null
        ? { min: t.price_range_checkout_usd.min, max: t.price_range_checkout_usd.max }
        : null,
      cash_range_usd: t.price_range_cash_usd,
      lowest_checkout: t.lowest_checkout_offer,
      lowest_partner_checkout: t.lowest_partner_checkout_offer
        ? {
            ...t.lowest_partner_checkout_offer,
            order_url: tagMcpOrderUrl(t.lowest_partner_checkout_offer.order_url),
          }
        : null,
      canonical_url: t.canonical_url,
    })),
  };
}

function tagMcpOrderUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.endsWith("labtestinsight.com") && parsed.pathname.startsWith("/go/")) {
      parsed.searchParams.set("src", "mcp");
      return parsed.toString();
    }
  } catch {
    // leave non-URL strings untouched
  }
  return url;
}

export function getLabTestPrices(dataset: PriceIndexDataset, testSlugOrQuery: string) {
  const test = resolveTest(dataset, testSlugOrQuery);
  if (!test) {
    return {
      found: false as const,
      query: testSlugOrQuery,
      message: `No lab test matched "${testSlugOrQuery}". Call search_lab_tests to browse all ${dataset.summary.total_tests} tracked tests.`,
    };
  }

  const offersSorted = Object.entries(test.offers)
    .map(([providerSlug, offer]: [string, PriceOffer]) => ({
      provider: providerSlug,
      provider_name: offer.provider_name,
      product_name_as_listed: offer.product_name_as_listed,
      cash_price_usd: offer.cash_price_usd,
      per_order_fee_usd: offer.per_order_fee_usd,
      checkout_total_usd: offer.checkout_total_usd,
      fee_disclosed: offer.per_order_fee_usd !== null,
      date_recorded: offer.date_recorded,
      source_type: offer.source_type,
      source_url: offer.source_url,
      affiliate_partner: offer.affiliate_partner,
      order_url: tagMcpOrderUrl(offer.order_url),
      note: offer.note || undefined,
    }))
    .sort((a, b) => {
      const aVal = a.checkout_total_usd ?? Number.POSITIVE_INFINITY;
      const bVal = b.checkout_total_usd ?? Number.POSITIVE_INFINITY;
      if (aVal !== bVal) return aVal - bVal;
      return a.cash_price_usd - b.cash_price_usd;
    });

  return {
    found: true as const,
    slug: test.slug,
    name: test.name,
    dataset_tier: test.dataset_tier,
    canonical_url: test.canonical_url,
    guide_url: test.guide_url ?? null,
    price_index_url: test.price_index_url ?? null,
    calculator_url: test.calculator_url ?? dataset.urls.multi_test_cart_calculator_url,
    price_range_cash_usd: test.price_range_cash_usd,
    price_range_checkout_usd: test.price_range_checkout_usd,
    lowest_checkout_offer: test.lowest_checkout_offer,
    lowest_partner_checkout_offer: test.lowest_partner_checkout_offer
      ? {
          ...test.lowest_partner_checkout_offer,
          order_url: tagMcpOrderUrl(test.lowest_partner_checkout_offer.order_url),
        }
      : null,
    offers_ranked_by_checkout_total: offersSorted,
    disclosure:
      "All checkout totals add each provider's disclosed per-order fee once. Non-partner rows carry affiliate_partner=false and earn $0; partner rows may earn a commission via order_url. No purchase was completed during price audits; verify final price at checkout.",
    attribution: dataset.attribution_required,
  };
}

export interface CartProviderRow {
  provider: string;
  provider_name: string;
  affiliate_partner: boolean;
  tests_covered: number;
  tests_requested: number;
  missing_tests: string[];
  subtotal_cash_usd: number;
  per_order_fee_usd: number | null;
  cart_checkout_total_usd: number | null;
  fee_note: string;
  order_storefront_url: string | null;
  review_url: string | null;
  line_items: Array<{
    slug: string;
    name: string;
    cash_price_usd: number;
    date_recorded: string | null;
    order_url: string | null;
  }>;
}

export function compareLabCart(dataset: PriceIndexDataset, testSlugsOrQueries: string[]) {
  const uniqueInputs = [...new Set(testSlugsOrQueries.map((s) => s.trim()).filter(Boolean))];
  const resolved: TestRecord[] = [];
  const unresolved: string[] = [];
  const seenSlugs = new Set<string>();

  for (const item of uniqueInputs) {
    const match = resolveTest(dataset, item);
    if (!match) {
      unresolved.push(item);
      continue;
    }
    if (!seenSlugs.has(match.slug)) {
      seenSlugs.add(match.slug);
      resolved.push(match);
    }
  }

  if (resolved.length === 0) {
    return {
      ok: false as const,
      unresolved,
      message: "None of the requested tests matched the LabTestInsight Price Index. Call search_lab_tests first.",
    };
  }

  const providerSlugs = new Set<string>();
  for (const t of resolved) {
    for (const p of Object.keys(t.offers)) providerSlugs.add(p);
  }

  const rows: CartProviderRow[] = [];
  for (const pSlug of providerSlugs) {
    const meta = dataset.providers[pSlug];
    if (!meta) continue;
    const lineItems: CartProviderRow["line_items"] = [];
    const missing: string[] = [];
    let subtotal = 0;

    for (const t of resolved) {
      const offer = t.offers[pSlug];
      if (!offer) {
        missing.push(t.slug);
        continue;
      }
      subtotal += offer.cash_price_usd;
      lineItems.push({
        slug: t.slug,
        name: t.name,
        cash_price_usd: offer.cash_price_usd,
        date_recorded: offer.date_recorded,
        order_url: tagMcpOrderUrl(offer.order_url),
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;
    const fee = meta.per_order_fee_usd;
    const total = fee !== null ? Math.round((subtotal + fee) * 100) / 100 : null;

    rows.push({
      provider: pSlug,
      provider_name: meta.name,
      affiliate_partner: meta.affiliate_partner,
      tests_covered: lineItems.length,
      tests_requested: resolved.length,
      missing_tests: missing,
      subtotal_cash_usd: subtotal,
      per_order_fee_usd: fee,
      cart_checkout_total_usd: total,
      fee_note: meta.fee_note,
      order_storefront_url: tagMcpOrderUrl(meta.order_storefront_url),
      review_url: meta.review_url,
      line_items: lineItems,
    });
  }

  const sortRows = (a: CartProviderRow, b: CartProviderRow) => {
    const aTotal = a.cart_checkout_total_usd ?? Number.POSITIVE_INFINITY;
    const bTotal = b.cart_checkout_total_usd ?? Number.POSITIVE_INFINITY;
    if (aTotal !== bTotal) return aTotal - bTotal;
    return a.subtotal_cash_usd - b.subtotal_cash_usd;
  };

  const fullCoverage = rows.filter((r) => r.missing_tests.length === 0).sort(sortRows);
  const partialCoverage = rows
    .filter((r) => r.missing_tests.length > 0)
    .sort((a, b) => b.tests_covered - a.tests_covered || sortRows(a, b));

  return {
    ok: true as const,
    resolved_tests: resolved.map((t) => ({ slug: t.slug, name: t.name, canonical_url: t.canonical_url })),
    unresolved_inputs: unresolved,
    full_coverage_providers: fullCoverage,
    partial_coverage_providers: partialCoverage,
    interactive_calculator_url: dataset.urls.multi_test_cart_calculator_url,
    note:
      "Multi-test cart totals apply each provider's disclosed per-order fee once across the whole order. Providers whose checkout fee is not publicly disclosed have cart_checkout_total_usd=null. Also check bundled wellness/hormone panels on the interactive calculator, which can beat a la carte totals.",
    attribution: dataset.attribution_required,
  };
}

export function listLabProviders(dataset: PriceIndexDataset) {
  const counts: Record<string, number> = {};
  for (const t of Object.values(dataset.tests)) {
    for (const p of Object.keys(t.offers)) {
      counts[p] = (counts[p] ?? 0) + 1;
    }
  }

  const providers = Object.entries(dataset.providers)
    .map(([slug, p]) => ({
      slug,
      name: p.name,
      homepage: p.homepage,
      per_order_fee_usd: p.per_order_fee_usd,
      fee_note: p.fee_note,
      tests_tracked: counts[slug] ?? 0,
      affiliate_partner: p.affiliate_partner,
      order_storefront_url: tagMcpOrderUrl(p.order_storefront_url),
      review_url: p.review_url,
    }))
    .sort((a, b) => b.tests_tracked - a.tests_tracked || a.name.localeCompare(b.name));

  return {
    total_providers: providers.length,
    dataset_version: dataset.version,
    providers,
    price_index_url: dataset.urls.price_index_url,
    state_availability_url: dataset.urls.state_availability_url,
    attribution: dataset.attribution_required,
  };
}
