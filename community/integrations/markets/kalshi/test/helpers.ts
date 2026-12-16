/**
 * A stand-in for Kalshi's public market data, answering in the shapes the real one answered on 16 December 2026
 * (dollar amounts and counts as strings, `result` "" until settled). Nothing here reaches the network.
 */
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { createCaller, type Env, type FetchLike } from "../../../kit/src/index.ts";
import { createAdapter } from "../src/app.ts";

export const NOW = Date.parse("2026-12-16T12:00:00Z");
const BASE = "https://kalshi.adapter.example";
const API = "https://external-api.kalshi.com/trade-api/v2";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const series = (ticker: string, title: string, category: string, over: Record<string, unknown> = {}) => ({ ticker, title, category, categories: [category], tags: [], volume_fp: "1000.00", ...over });
export const market = (ticker: string, name: string, over: Record<string, unknown> = {}) => ({
  ticker, title: `Will it be ${name}?`, yes_sub_title: name, strike_type: "custom", yes_bid_dollars: "0.4000", yes_ask_dollars: "0.4200", last_price_dollars: "0.5000",
  volume_fp: "100.50", close_time: "2027-03-17T17:59:00Z", status: "active", result: "", ...over,
});
export const event = (event_ticker: string, title: string, markets: any[], over: Record<string, unknown> = {}) => ({ event_ticker, series_ticker: event_ticker.split("-")[0], title, sub_title: "", category: "Economics", mutually_exclusive: false, markets: markets.map((m) => ({ ...m, event_ticker })), ...over });
const settled = (result: "yes" | "no") => ({ status: "finalized", result, settlement_ts: "2026-12-09T19:05:56.217627Z", close_time: "2026-12-09T18:59:00Z", yes_bid_dollars: "0.0000", yes_ask_dollars: "1.0000" });

export const SERIES = [
  series("KXFEDDECISION", "Fed meeting", "Economics", { tags: ["Fed"], volume_fp: "714116298.00" }),
  series("KXCPIYOY", "CPI year-over-year", "Economics", { tags: ["Inflation"] }),
  series("KXRECSSNBER", "Recession", "Economics"),
  series("KXINXY", "S&P price range", "Financials"),
  series("KXHIGHNY", "Highest temperature in NYC", "Climate and Weather"),
  // Left out, each for another reason.
  series("KXSUPERBOWLAD", "Super Bowl ads", "Companies"),
  series("KXNVDACEO", "Next NVIDIA CEO", "Financials", { categories: ["Financials", "Companies", "Politics"] }),
  series("KXMINERS", "Mining stocks", "Companies", { tags: ["Crypto"] }),
  series("KXBTCCO", "Companies holding bitcoin", "Companies"),
  series("KXTAX", "Recession tax cut", "Economics"),
  series("KXPRES", "Presidential race", "Elections"),
  series("KXNFL", "Football", "Sports"),
];
export const EVENTS = [
  event("KXFEDDECISION-27MAR", "Fed decision in Mar 2027?", [market("KXFEDDECISION-27MAR-C25", "Cut 25bps", { yes_bid_dollars: "0.0000", yes_ask_dollars: "0.0100" }), market("KXFEDDECISION-27MAR-H0", "Fed maintains rate"), market("KXFEDDECISION-27MAR-H25", "Hike 25bps", { yes_bid_dollars: "0.1000", yes_ask_dollars: "0.9000" })], { mutually_exclusive: true, sub_title: "On Mar 17, 2027" }),
  event("KXFEDDECISION-26DEC", "Fed decision in Dec 2026?", [market("KXFEDDECISION-26DEC-H0", "Fed maintains rate", settled("no")), market("KXFEDDECISION-26DEC-H25", "Hike 25bps", settled("yes"))], { mutually_exclusive: true, status: "settled" }),
  event("KXCPIYOY-27JAN", "CPI YoY in January", [market("KXCPIYOY-27JAN-T3.1", "Above 3.1%", { strike_type: "greater", floor_strike: 3.1 }), market("KXCPIYOY-27JAN-T2.9", "Above 2.9%", { strike_type: "greater", floor_strike: 2.9 })]),
  event("KXRECSSNBER-27", "Recession in 2027?", [market("KXRECSSNBER-27", "Starts", { strike_type: undefined, yes_bid_dollars: "0.2700", yes_ask_dollars: "0.2800" })]),
  event("KXINXY-27", "S&P close price end of 2027?", [market("KXINXY-27-T9000", "9000 or above", { strike_type: "greater", floor_strike: 8999.99 }), market("KXINXY-27-B8500", "8000 to 8999.99", { strike_type: "between", floor_strike: 8000, cap_strike: 8999.99 }), market("KXINXY-27-T8000", "7999.99 or below", { strike_type: "less", cap_strike: 8000 })], { category: "Financials", mutually_exclusive: true }),
  event("KXHIGHNY-26DEC17", "Highest temperature in New York City tomorrow?", [market("KXHIGHNY-26DEC17-T43", "43 to 44", { close_time: "2026-12-18T04:59:00Z" })], { category: "Climate and Weather" }),
  event("KXTAX-27", "Will a recession tax cut pass the Senate?", [market("KXTAX-27", "Yes")]),
  event("KXSUPERBOWLAD-27", "Which brands advertise at the big game?", [market("KXSUPERBOWLAD-27-A", "A brand")], { category: "Companies" }),
  event("KXNFL-27", "Who wins?", [market("KXNFL-27-A", "A team")], { category: "Sports" }),
];

export function fakeKalshi() {
  const calls: string[] = [];
  const state = { fail: 0, status: 429 };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetch: FetchLike = async (input) => {
    const u = new URL(String(input));
    if (!u.href.startsWith(API)) throw new Error(`not Kalshi: ${u.href}`);
    const path = u.pathname.replace("/trade-api/v2", "");
    calls.push(`${path}${u.search}`);
    if (state.fail > 0) {
      state.fail--;
      return json(state.status, { error: { code: "too_many_requests" } });
    }
    const none = json(404, { error: { code: "not_found" } });
    let m;
    if (path === "/exchange/status") return json(200, { exchange_active: true });
    if (path === "/series") return json(200, { series: SERIES.filter((s) => s.category === u.searchParams.get("category")) });
    if ((m = /^\/series\/([^/]+)$/.exec(path))) return SERIES.some((s) => s.ticker === m![1]) ? json(200, { series: SERIES.find((s) => s.ticker === m![1]) }) : none;
    if (path === "/events") return json(200, { events: EVENTS.filter((e) => e.series_ticker === u.searchParams.get("series_ticker") && !("status" in e)) });
    if ((m = /^\/events\/([^/]+)$/.exec(path))) return EVENTS.some((e) => e.event_ticker === m![1]) ? json(200, { event: EVENTS.find((e) => e.event_ticker === m![1]) }) : none;
    if ((m = /^\/markets\/([^/]+)$/.exec(path))) {
      const found = EVENTS.flatMap((e) => e.markets).find((x) => x.ticker === m![1]);
      return found ? json(200, { market: found }) : none;
    }
    if (/\/candlesticks$/.test(path))
      return json(200, {
        candlesticks: [
          { end_period_ts: 1797138000, price: { close_dollars: "0.3000" }, yes_bid: { close_dollars: "0.2800" }, yes_ask: { close_dollars: "0.3000" } },
          { end_period_ts: 1797224400, price: {}, yes_bid: { close_dollars: "0.0000" }, yes_ask: { close_dollars: "1.0000" } },
          { end_period_ts: 1797310800, price: { close_dollars: "0.4000" }, yes_bid: { close_dollars: "0.1000" }, yes_ask: { close_dollars: "0.9000" } },
        ],
      });
    return none;
  };
  return { fetch, calls, state };
}

export function makeApp(env: Env = {}) {
  const key = generateKeyPairSync("ed25519").privateKey;
  const caller = { baseUrl: BASE, listing: "kalshi", key, kid: "bizplug-test", contract: "market/1" };
  const kalshi = fakeKalshi();
  const time = { at: NOW };
  const made = createAdapter(
    {
      ADAPTER_BASE_URL: BASE,
      ADAPTER_SIGNING_KEY: generateKeyPairSync("ed25519").privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
      CONNECTION_SECRET_KEY: randomBytes(32).toString("base64"),
      BIZPLUG_KEYS_JSON: JSON.stringify(createCaller(caller).jwks),
      ...env,
    },
    { fetch: kalshi.fetch, now: () => time.at, pause: 1 },
  );
  const bizplug = createCaller({ ...caller, handle: made.handle, now: () => time.at });
  const get = (path: string) => bizplug.call("GET", path);
  return { ...made, kalshi, bizplug, get, time, search: async (q: string) => (await get(`/v1/markets?q=${encodeURIComponent(q)}`)).json.markets.map((m: any) => m.id) as string[] };
}
