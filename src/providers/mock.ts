import type { Candle, IntradayInterval, MarketDataProvider, Quote } from "../types.js";

export class MockMarketDataProvider implements MarketDataProvider {
  async getQuote(symbol: string): Promise<Quote> {
    return {
      symbol,
      lastPrice: null,
      timestamp: new Date().toISOString(),
      source: "mock",
      delayed: false
    };
  }

  async getIntraday(_symbol: string, _interval: IntradayInterval): Promise<Candle[]> {
    return [];
  }

  async getMarketStatus() {
    return {
      market: "NSE",
      status: "unknown" as const,
      timestamp: new Date().toISOString()
    };
  }
}
