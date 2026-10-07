import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { NseMarketDataProvider } from "../../../src/providers/nse";

const provider = new NseMarketDataProvider();

const handler = createMcpHandler((server) => {
  server.registerTool(
    "get_market_status",
    {
      title: "NSE Market Status",
      description: "Get the current NSE Capital Market status from NSE.",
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
      description:
        "Get the latest NIFTY 50 price from the NSE website data endpoint. " +
        "The NSE website feed may be delayed and can be subject to access/rate limits.",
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
      description:
        "Get current-day NIFTY 50 1-minute or 5-minute OHLC candles. " +
        "Candles are reconstructed from NSE chart price points; volume is not provided.",
      inputSchema: z.object({
        interval: z.enum(["1m", "5m"]).default("5m")
      })
    },
    async ({ interval }) => {
      try {
        const candles = await provider.getIntraday("NIFTY 50", interval);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  symbol: "NIFTY 50",
                  interval,
                  candles,
                  source: "NSE website API",
                  volumeAvailable: false
                },
                null,
                2
              )
            }
          ]
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: error instanceof Error ? error.message : String(error)
            }
          ]
        };
      }
    }
  );
});

export { handler as GET, handler as POST, handler as DELETE };
