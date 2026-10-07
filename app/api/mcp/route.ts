import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { MockMarketDataProvider } from "../../../src/providers/mock.js";

const provider = new MockMarketDataProvider();

const handler = createMcpHandler((server) => {
  server.registerTool(
    "get_market_status",
    {
      title: "NSE Market Status",
      description: "Get the current NSE market status.",
      inputSchema: z.object({})
    },
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify(await provider.getMarketStatus(), null, 2)
        }
      ]
    })
  );

  server.registerTool(
    "get_nifty_quote",
    {
      title: "NIFTY 50 Quote",
      description: "Get the latest NIFTY 50 quote from the configured market-data provider.",
      inputSchema: z.object({})
    },
    async () => ({
      content: [
        {
          type: "text",
          text: JSON.stringify(await provider.getQuote("NIFTY 50"), null, 2)
        }
      ]
    })
  );

  server.registerTool(
    "get_nifty_intraday",
    {
      title: "NIFTY 50 Intraday",
      description: "Get NIFTY 50 intraday OHLC candles at 1-minute or 5-minute intervals.",
      inputSchema: z.object({
        interval: z.enum(["1m", "5m"]).default("5m")
      })
    },
    async ({ interval }) => ({
      content: [
        {
          type: "text",
          text: JSON.stringify(
            await provider.getIntraday("NIFTY 50", interval),
            null,
            2
          )
        }
      ]
    })
  );
});

export { handler as GET, handler as POST };
