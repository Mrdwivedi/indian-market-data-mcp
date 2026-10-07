import type { Candle, IntradayInterval, MarketDataProvider, Quote } from "../types";

const NSE_BASE_URL = "https://www.nseindia.com";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36";

const CACHE_TTL_MS = 5_000;

type CacheEntry = {
  expiresAt: number;
  value: unknown;
};

const cache = new Map<string, CacheEntry>();

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function getCookieHeader(setCookie: string | null): string | undefined {
  if (!setCookie) return undefined;
  const cookies = setCookie
    .split(/,(?=[^;]+?=)/)
    .map((cookie) => cookie.split(";")[0]?.trim())
    .filter(Boolean);
  return cookies.length ? cookies.join("; ") : undefined;
}

async function fetchNseJson<T>(path: string): Promise<T> {
  const cached = cache.get(path);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as T;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const commonHeaders: HeadersInit = {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "en-US,en;q=0.9",
      Referer: NSE_BASE_URL + "/",
      "User-Agent": USER_AGENT,
      "X-Requested-With": "XMLHttpRequest",
      Pragma: "no-cache",
      "Cache-Control": "no-cache"
    };

    const landing = await fetch(NSE_BASE_URL + "/", {
      headers: commonHeaders,
      cache: "no-store",
      signal: controller.signal
    });

    const cookie = getCookieHeader(landing.headers.get("set-cookie"));

    const response = await fetch(NSE_BASE_URL + path, {
      headers: {
        ...commonHeaders,
        ...(cookie ? { Cookie: cookie } : {})
      },
      cache: "no-store",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`NSE returned HTTP ${response.status} for ${path}`);
    }

    const value = (await response.json()) as T;
    cache.set(path, { expiresAt: Date.now() + CACHE_TTL_MS, value });
    return value;
  } finally {
    clearTimeout(timeout);
  }
}

type AllIndicesResponse = {
  data?: Array<Record<string, unknown>>;
};

function findNifty50(payload: AllIndicesResponse): Record<string, unknown> {
  const records = Array.isArray(payload?.data) ? payload.data : [];
  const match = records.find((item) => {
    const symbol = String(
      item.indexSymbol ?? item.index ?? item.indexName ?? ""
    ).trim().toUpperCase();
    return symbol === "NIFTY 50" || symbol === "NIFTY50";
  });

  if (!match) {
    throw new Error("NIFTY 50 was not present in NSE allIndices response");
  }

  return match;
}

export class NseMarketDataProvider implements MarketDataProvider {
  async getQuote(symbol: string): Promise<Quote> {
    if (symbol.toUpperCase() !== "NIFTY 50") {
      throw new Error("This provider currently supports NIFTY 50 only");
    }

    const payload = await fetchNseJson<AllIndicesResponse>("/api/allIndices");
    const record = findNifty50(payload);

    const lastPrice =
      numberValue(record.last) ??
      numberValue(record.indexValue) ??
      numberValue(record.lastPrice);

    if (lastPrice === null) {
      throw new Error("NSE response did not contain a usable NIFTY 50 last price");
    }

    return {
      symbol: "NIFTY 50",
      lastPrice,
      timestamp: new Date().toISOString(),
      source: "NSE website API",
      delayed: true
    };
  }

  async getIntraday(
    symbol: string,
    interval: IntradayInterval
  ): Promise<Candle[]> {
    if (symbol.toUpperCase() !== "NIFTY 50") {
      throw new Error("This provider currently supports NIFTY 50 only");
    }

    const legacyPayload = await fetchNseJson<{
      grapthData?: unknown[];
      graphData?: unknown[];
      data?: unknown[];
    }>(
      "/api/chart-databyindex?index=NIFTY%2050&indices=true"
    );

    let raw =
      (Array.isArray(legacyPayload.grapthData) && legacyPayload.grapthData) ||
      (Array.isArray(legacyPayload.graphData) && legacyPayload.graphData) ||
      (Array.isArray(legacyPayload.data) && legacyPayload.data) ||
      [];

    // NSE has also exposed chart data through the newer NextApi route.
    // Fall back to it when the older chart-databyindex route returns no points.
    if (!raw.length) {
      const nextPayload = await fetchNseJson<{
        grapthData?: unknown[];
        graphData?: unknown[];
        data?: unknown[];
      }>(
        "/api/NextApi/apiClient/GetQuoteApi?functionName=getSymbolChartData&symbol=NIFTY%2050&days=1D"
      );

      raw =
        (Array.isArray(nextPayload.grapthData) && nextPayload.grapthData) ||
        (Array.isArray(nextPayload.graphData) && nextPayload.graphData) ||
        (Array.isArray(nextPayload.data) && nextPayload.data) ||
        [];
    }

    const points = raw
      .map((item) => {
        if (!Array.isArray(item) || item.length < 2) return null;

        const timestamp = numberValue(item[0]);
        const price = numberValue(item[1]);

        if (timestamp === null || price === null) return null;

        // NSE chart timestamps are normally milliseconds. Be defensive
        // in case an upstream response ever sends seconds.
        const normalizedTimestamp =
          timestamp < 10_000_000_000 ? timestamp * 1000 : timestamp;

        return {
          timestamp: normalizedTimestamp,
          price
        };
      })
      .filter(
        (item): item is { timestamp: number; price: number } =>
          item !== null
      )
      .sort((a, b) => a.timestamp - b.timestamp);

    if (!points.length) return [];

    const dateFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });

    // Keep the latest trading day represented by the chart response.
    const latestDate = dateFormatter.format(
      new Date(points[points.length - 1].timestamp)
    );

    const sessionPoints = points.filter(
      (point) => dateFormatter.format(new Date(point.timestamp)) === latestDate
    );

    const bucketMs = interval === "1m" ? 60_000 : 300_000;
    const buckets = new Map<number, Candle>();

    for (const point of sessionPoints) {
      const bucket = Math.floor(point.timestamp / bucketMs) * bucketMs;
      const existing = buckets.get(bucket);

      if (!existing) {
        buckets.set(bucket, {
          timestamp: new Date(bucket).toISOString(),
          open: point.price,
          high: point.price,
          low: point.price,
          close: point.price
        });
        continue;
      }

      existing.high = Math.max(existing.high, point.price);
      existing.low = Math.min(existing.low, point.price);
      existing.close = point.price;
    }

    return [...buckets.values()].sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }

  async getMarketStatus() {
    const payload = await fetchNseJson<{
      marketState?: Array<Record<string, unknown>>;
    }>("/api/marketStatus");

    const states = Array.isArray(payload.marketState) ? payload.marketState : [];
    const capitalMarket =
      states.find((item) =>
        String(item.market ?? "").toLowerCase().includes("capital")
      ) ?? states[0];

    const rawStatus = String(
      capitalMarket?.marketStatus ?? capitalMarket?.status ?? ""
    ).toLowerCase();

    const status: "open" | "closed" | "unknown" =
      rawStatus.includes("open")
        ? "open"
        : rawStatus.includes("closed") ||
            rawStatus.includes("pre-open") ||
            rawStatus.includes("preopen")
          ? "closed"
          : "unknown";

    return {
      market: "NSE Capital Market",
      status,
      timestamp: new Date().toISOString()
    };
  }
}
