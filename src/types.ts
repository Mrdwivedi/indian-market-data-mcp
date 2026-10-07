export type IntradayInterval = "1m" | "5m";

export interface Quote {
  symbol: string;
  lastPrice: number | null;
  timestamp: string;
  source: string;
  delayed: boolean;
}

export interface Candle {
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface MarketDataProvider {
  getQuote(symbol: string): Promise<Quote>;
  getIntraday(symbol: string, interval: IntradayInterval): Promise<Candle[]>;
  getMarketStatus(): Promise<{
    market: string;
    status: "open" | "closed" | "unknown";
    timestamp: string;
  }>;
}
