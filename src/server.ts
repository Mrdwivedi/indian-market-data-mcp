import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MockMarketDataProvider } from "./providers/mock.js";
import type { IntradayInterval, MarketDataProvider } from "./types.js";

const providerName = process.env.MARKET_DATA_PROVIDER ?? "mock";

const provider: MarketDataProvider = new MockMarketDataProvider();

const server = new McpServer({
  name: "indian-market-data-mcp",
  version: "0.1.0"
});

server.tool(
  "get_market_status",
  "Get the current NSE market status.",
  {},
  async () => {
    const result = await provider.getMarketStatus();
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

server.tool(
  "get_nifty_quote",
  "Get the latest NIFTY 50 quote from the configured market-data provider.",
  {},
  async () => {
    const result = await provider.getQuote("NIFTY 50");
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

server.tool(
  "get_nifty_intraday",
  "Get NIFTY 50 intraday OHLC candles.",
  { interval: z.enum(["1m", "5m"]).default("5m") },
  async ({ interval }) => {
    const result = await provider.getIntraday("NIFTY 50", interval as IntradayInterval);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
);

console.log(JSON.stringify({
  service: "indian-market-data-mcp",
  provider: providerName,
  status: "ready",
  tools: ["get_market_status", "get_nifty_quote", "get_nifty_intraday"]
}));
