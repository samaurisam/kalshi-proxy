/**
 * Kalshi CORS Proxy — Lambda handler (Node 20, native fetch)
 * Proxies public read endpoints from Kalshi's API to bypass browser CORS restrictions.
 * No auth required for market data reads.
 */

const KALSHI_BASE = "https://api.elections.kalshi.com/trade-api/v2";

// Series we care about for housing/macro analysis
const DEFAULT_SERIES = [
  "KXUSHOMEVAL",     // US Typical Home Value (Zillow ZHVI)
  "KXFED",           // Fed Funds Rate path
  "KXCPI",           // CPI month-over-month
  "KXCPIYOY",        // CPI year-over-year
  "KXU3",            // Unemployment Rate (U-3)
  "KXMORTGAGERATE",  // 30-Year Mortgage Rate
  "KXEHSALES",       // Existing Home Sales
  "KXHOUSINGSTART",  // Housing Starts
  "KXNHSALES",       // New Home Sales
];

const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fetchWithRetry = async (url, retries = 3, delayMs = 300) => {
  for (let attempt = 0; attempt < retries; attempt++) {
    const res = await fetch(url, { headers: { "Accept": "application/json" } });
    if (res.status === 429 && attempt < retries - 1) {
      await sleep(delayMs * (attempt + 1));
      continue;
    }
    return res;
  }
};

export const handler = async (event) => {
  // Handle CORS preflight
  if (event.requestContext?.http?.method === "OPTIONS") {
    return { statusCode: 200, headers: CORS_HEADERS, body: "" };
  }

  try {
    // Single market fetch (e.g. ?market=kxhfhousing-27)
    const requestedMarket = event.queryStringParameters?.market;
    if (requestedMarket) {
      const url = `${KALSHI_BASE}/markets/${requestedMarket.toUpperCase()}`;
      const res = await fetchWithRetry(url);
      if (!res.ok) {
        return { statusCode: res.status, headers: CORS_HEADERS, body: JSON.stringify({ error: `HTTP ${res.status}` }) };
      }
      const data = await res.json();
      const m = data.market;
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ticker:     m.ticker,
          title:      m.title,
          yes_bid:    m.yes_bid_dollars    ?? m.yes_bid    / 100,
          yes_ask:    m.yes_ask_dollars    ?? m.yes_ask    / 100,
          last_price: m.last_price_dollars ?? m.last_price / 100,
          close_time: m.close_time,
          fetched_at: new Date().toISOString(),
        }),
      };
    }

    const requestedSeries = event.queryStringParameters?.series
      ? event.queryStringParameters.series.split(",")
      : DEFAULT_SERIES;

    const results = {};

    // Fetch sequentially with retry to avoid Kalshi rate-limiting (HTTP 429)
    for (const series of requestedSeries) {
      const url = `${KALSHI_BASE}/markets?series_ticker=${series}&limit=100&status=open`;
      const res = await fetchWithRetry(url);

      if (!res.ok) {
        results[series] = { error: `HTTP ${res.status}`, markets: [] };
        continue;
      }

      const data = await res.json();
      results[series] = {
        markets: (data.markets || []).map((m) => ({
          ticker:              m.ticker,
          title:               m.title,
          subtitle:            m.subtitle,
          close_time:          m.close_time,
          yes_bid:             m.yes_bid_dollars  ?? m.yes_bid  / 100,
          yes_ask:             m.yes_ask_dollars  ?? m.yes_ask  / 100,
          last_price:          m.last_price_dollars ?? m.last_price / 100,
          volume_24h:          m.volume_24h_fp ?? m.volume_24h,
          open_interest:       m.open_interest_fp ?? m.open_interest,
        })),
      };
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ series: results, fetched_at: new Date().toISOString() }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: err.message }),
    };
  }
};
