export const metadata = {
  title: "Indian Market Data MCP",
  description: "Indian market data MCP service"
};

export default function RootLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
