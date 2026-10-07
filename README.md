# Indian Market Data MCP

A provider-agnostic MCP/API service for Indian market data.

## Initial goal
- NIFTY 50 quote
- NIFTY 50 intraday OHLC (1m / 5m)
- Market status
- Swappable data-provider adapter

## Architecture

Client / ChatGPT
        ↓
MCP / HTTP API
        ↓
Market Data Adapter
        ↓
NSE / Broker / Licensed Data API

## Status

Project scaffold created. Market-data provider will be added through an adapter so the backend can switch providers without changing the MCP interface.
