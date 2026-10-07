import { NextResponse } from "next/server";
import { NseMarketDataProvider } from "../../../src/providers/nse";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const provider = new NseMarketDataProvider();
    const quote = await provider.getQuote("NIFTY 50");

    return NextResponse.json({
      ok: true,
      ...quote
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
