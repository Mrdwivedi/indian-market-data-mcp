export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 820, margin: "80px auto", padding: "0 24px" }}>
      <h1>Indian Market Data MCP</h1>
      <p>MCP endpoint: <code>/api/mcp</code></p>
      <p>
        NIFTY 50 quote, market status and current-day 1m/5m candles are connected
        to NSE data.
      </p>
    </main>
  );
}
