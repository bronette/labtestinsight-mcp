import { readFile } from "node:fs/promises";

export interface ProviderMeta {
  name: string;
  homepage: string;
  per_order_fee_usd: number | null;
  fee_note: string;
  affiliate_partner: boolean;
  order_storefront_url: string | null;
  review_url: string | null;
}

export interface PriceOffer {
  provider_name: string;
  product_name_as_listed: string;
  cash_price_usd: number;
  per_order_fee_usd: number | null;
  checkout_total_usd: number | null;
  date_recorded: string | null;
  source_url: string | null;
  source_type: string;
  affiliate_partner: boolean;
  order_url: string | null;
  note: string;
}

export interface TestRecord {
  slug: string;
  name: string;
  dataset_tier: string;
  canonical_url: string;
  price_index_url?: string | null;
  guide_url?: string | null;
  calculator_url?: string | null;
  price_range_cash_usd: { min: number | null; max: number | null };
  price_range_checkout_usd: {
    min: number | null;
    max: number | null;
    providers_counted: number;
    providers_excluded_fee_unknown: string[];
  };
  lowest_checkout_offer: {
    provider: string;
    provider_name: string;
    cash_price_usd: number;
    per_order_fee_usd: number;
    checkout_total_usd: number;
  } | null;
  lowest_partner_checkout_offer: {
    provider: string;
    provider_name: string;
    cash_price_usd: number;
    per_order_fee_usd: number;
    checkout_total_usd: number;
    order_url: string | null;
  } | null;
  offers: Record<string, PriceOffer>;
}

export interface PriceIndexDataset {
  dataset_name: string;
  version: string;
  core_index_date: string;
  supplemental_guides_date: string;
  license: string;
  attribution_required: string;
  urls: Record<string, string>;
  methodology: string;
  summary: {
    total_tests: number;
    core_price_index_tests: number;
    specialty_guide_tests: number;
    total_price_records: number;
    price_records_by_source_type: Record<string, number>;
    date_recorded_oldest: string;
    date_recorded_newest: string;
    total_providers: number;
  };
  providers: Record<string, ProviderMeta>;
  tests: Record<string, TestRecord>;
}

export const DEFAULT_API_URL = "https://labtestinsight.com/api/price-index.json";
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

export class PriceIndexClient {
  private readonly source: string;
  private cache: PriceIndexDataset | null = null;
  private cachedAt = 0;
  private etag: string | null = null;

  constructor(source?: string) {
    this.source = source ?? process.env.LABTESTINSIGHT_API_URL ?? DEFAULT_API_URL;
  }

  async getDataset(forceRefresh = false): Promise<PriceIndexDataset> {
    const now = Date.now();
    if (!forceRefresh && this.cache && now - this.cachedAt < CACHE_TTL_MS) {
      return this.cache;
    }

    if (!this.source.startsWith("http://") && !this.source.startsWith("https://")) {
      const raw = await readFile(this.source, "utf-8");
      const parsed = JSON.parse(raw) as PriceIndexDataset;
      this.cache = parsed;
      this.cachedAt = now;
      return parsed;
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": "labtestinsight-mcp/1.0.0 (+https://labtestinsight.com/price-index/)",
    };
    if (this.etag && this.cache) {
      headers["If-None-Match"] = this.etag;
    }

    try {
      const res = await fetch(this.source, {
        headers,
        signal: AbortSignal.timeout(15_000),
      });

      if (res.status === 304 && this.cache) {
        this.cachedAt = now;
        return this.cache;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching ${this.source}`);
      }

      const parsed = (await res.json()) as PriceIndexDataset;
      if (!parsed || typeof parsed !== "object" || !parsed.tests || !parsed.providers) {
        throw new Error("Invalid LabTestInsight price-index payload");
      }
      this.etag = res.headers.get("etag");
      this.cache = parsed;
      this.cachedAt = now;
      return parsed;
    } catch (err) {
      if (this.cache) {
        return this.cache;
      }
      throw err;
    }
  }
}
