import { NextRequest, NextResponse } from "next/server";
import { NseMarketDataProvider } from "../../../src/providers/nse";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const intervalParam = request.nextUrl.searchParams.get("interval") ?? "5m";

  if (intervalParam !== "1m" && intervalParam !== "5m") {
    return NextResponse.json(
      { ok: false, error: "interval must be 1m or 5m" },
      { status: 400 }
    );
  }

  try {
    const provider = new NseMarketDataProvider();
    const candles = await provider.getIntraday("NIFTY 50", intervalParam);

    return NextResponse.json({
      ok: true,
      symbol: "NIFTY 50",
      interval: intervalParam,
      count: candles.length,
      candles,
      source: "NSE website API",
      delayed: true,
      volumeAvailable: false
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      },
      { status: 502 }
    );
  }
}
