import type { Candle, IntradayInterval, MarketDataProvider, Quote } from "../types";

const NSE_BASE_URL = "https://www.nseindia.com";
const CHARTING_BASE_URL = "https://charting.nseindia.com";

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

async function fetchJson<T>(
  baseUrl: string,
  path: string,
  extraHeaders: HeadersInit = {},
  body?: unknown
): Promise<T> {
  const cacheKey = baseUrl + path + (body ? JSON.stringify(body) : "");

  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as T;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const commonHeaders: HeadersInit = {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent": USER_AGENT,
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      ...extraHeaders
    };

    await fetch(baseUrl + "/", {
      headers: commonHeaders,
      cache: "no-store",
      signal: controller.signal
    });

    const requestInit: RequestInit = {
      headers: {
        ...commonHeaders,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {})
      },
      cache: "no-store",
      signal: controller.signal,
      method: body !== undefined ? "POST" : "GET"
    };

    if (body !== undefined) {
      requestInit.body = JSON.stringify(body);
    }

    const response = await fetch(baseUrl + path, requestInit);

    if (!response.ok) {
      throw new Error(`${baseUrl} returned HTTP ${response.status} for ${path}`);
    }

    const value = (await response.json()) as T;
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value });

    return value;
  } finally {
    clearTimeout(timeout);
  }
}


async function fetchNseJson<T>(path: string): Promise<T> {
  return fetchJson<T>(NSE_BASE_URL, path, {
    Referer: NSE_BASE_URL + "/",
    "X-Requested-With": "XMLHttpRequest"
  });
}

type AllIndicesResponse = {
  data?: Array<Record<string, unknown>>;
};

function findNifty50(payload: AllIndicesResponse): Record<string, unknown> {
  const records = Array.isArray(payload?.data) ? payload.data : [];
  const match = records.find((item) => {
    const symbol = String(
      item.indexSymbol ?? item.index ?? item.indexName ?? ""
    )
      .trim()
      .toUpperCase();

    return symbol === "NIFTY 50" || symbol === "NIFTY50";
  });

  if (!match) {
    throw new Error("NIFTY 50 was not present in NSE allIndices response");
  }

  return match;
}

type ChartSymbolInfo = {
  symbol: string;
  scripcode: string | number;
  description?: string;
  type?: string;
};

type ChartSymbolSearchResponse = {
  status?: boolean;
  data?: ChartSymbolInfo[];
};

type ChartOHLCItem = {
  volume: number;
  high: number;
  low: number;
  time: number;
  close: number;
  open: number;
};

type ChartOHLCResponse = {
  status?: boolean;
  data?: ChartOHLCItem[];
};

async function getNiftyChartSymbol(): Promise<ChartSymbolInfo> {
  const payload = await fetchJson<ChartSymbolSearchResponse>(
    CHARTING_BASE_URL,
    "/v1/exchanges/symbolsDynamic",
    {
      Origin: CHARTING_BASE_URL,
      Referer: CHARTING_BASE_URL + "/",
      "X-Requested-With": "XMLHttpRequest"
    },
    { symbol: "NIFTY 50", segment: "IDX" }
  );

  const records = Array.isArray(payload.data) ? payload.data : [];
  const exact = records.find(
    (item: ChartSymbolInfo) =>
      item.symbol?.trim().toUpperCase() === "NIFTY 50"
  );

  const result = exact ?? records[0];

  if (!result?.scripcode) {
    throw new Error("NSE charting API did not return a NIFTY 50 chart token");
  }

  return result;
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

    const symbolInfo = await getNiftyChartSymbol();

    // NSE charting can return an empty response for a partial same-day range.
    // Ask for a slightly wider window and then keep only today's IST candles.
    const now = new Date();
    const todayIst = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(now);

    const todayStart = new Date(`${todayIst}T00:00:00+05:30`);
    const from = Math.floor(
      (todayStart.getTime() - 24 * 60 * 60 * 1000) / 1000
    );
    const to = Math.floor(now.getTime() / 1000);
    const timeInterval = interval === "1m" ? 1 : 5;

    const payload = {
      token: String(symbolInfo.scripcode),
      fromDate: from,
      toDate: to,
      symbol: symbolInfo.symbol,
      symbolType: symbolInfo.type ?? "Index",
      chartType: "I",
      timeInterval
    };

    const response = await fetchJson<ChartOHLCResponse>(
      CHARTING_BASE_URL,
      "/v1/charts/symbolHistoricalData",
      {
        Origin: CHARTING_BASE_URL,
        Referer: CHARTING_BASE_URL + "/",
        "X-Requested-With": "XMLHttpRequest"
      },
      payload
    );

    const records = Array.isArray(response.data) ? response.data : [];

    const dateFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });

    return records
      .filter(
        (item: ChartOHLCItem) =>
          numberValue(item.open) !== null &&
          numberValue(item.high) !== null &&
          numberValue(item.low) !== null &&
          numberValue(item.close) !== null &&
          numberValue(item.time) !== null
      )
      .map((item: ChartOHLCItem) => {
        const rawTime = Number(item.time);
        const timestamp =
          rawTime < 10_000_000_000 ? rawTime * 1000 : rawTime;

        return {
          timestamp: new Date(timestamp).toISOString(),
          open: Number(item.open),
          high: Number(item.high),
          low: Number(item.low),
          close: Number(item.close),
          volume: numberValue(item.volume) ?? undefined
        };
      })
      .filter(
        (candle) =>
          dateFormatter.format(new Date(candle.timestamp)) === todayIst
      )
      .sort(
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
      states.find((item: Record<string, unknown>) =>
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
