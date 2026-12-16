/** market/1 (DRAFT) in the kit: what BizPlug asks, the routes around a small adapter, no connection, and the contract's files. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AdapterError, MARKET_CATEGORIES, MARKET_SHAPES, createCaller, createKit, createMarketApp, loadKitConfig, readHistoryQuery, readMarketSearch, type Market } from "../src/index.ts";
import { bizplugKey, clock, env } from "./helpers.ts";

const says = (part: string) => (e: unknown) => e instanceof AdapterError && e.code === "invalid_request" && e.message.includes(part);
const search = (q: string) => readMarketSearch(new URL(`https://adapter.example/v1/markets?${q}`));
const history = (q: string) => readHistoryQuery(new URL(`https://adapter.example/v1/markets/A/history?${q}`));

test("a search and a history are read strictly", () => {
  assert.deepEqual(search(""), { q: "", limit: 10 });
  assert.deepEqual(search("q=%20fed%0A%20rate&category=economy&limit=4"), { q: "fed rate", category: "economy", limit: 4 });
  for (const q of ["category=sports", "category=elections", "category=politics"]) assert.throws(() => search(q), says("category"), q);
  for (const q of ["limit=0", "limit=21", "limit=x"]) assert.throws(() => search(q), says("limit"), q);
  assert.deepEqual(history("outcome=A-1"), { outcome: "A-1", days: 30 });
  for (const [q, part] of [["", "outcome"], ["outcome=a/b", "outcome"], ["outcome=A&days=91", "days"]]) assert.throws(() => history(q), says(part), q);
});

test("every call is signed, there is nothing to connect, and only the four reads exist", async () => {
  const time = clock();
  const cfg = loadKitConfig(env({ REQUIRE_SIGNED_READS: "off" }), { id: "outlook", tokenPrefix: "out" });
  const m: Market = { id: "A", title: "A?", category: "economy", shape: "yes_no", status: "open", closes_at: "2027-01-01T00:00:00.000Z", outcomes: [{ id: "A", name: "Yes", question: "A?", chance: null }], volume: 0, source: "Example", read_at: "2026-12-16T00:00:00.000Z" };
  const handle = createMarketApp(createKit<Record<string, never>>(cfg, { now: time.now }), {
    status: async () => ({ ok: true, label: "Example" }),
    search: async () => [m],
    market: async (id) => {
      if (id !== "A") throw new AdapterError("not_found", "No such market here.");
      return m;
    },
    history: async () => [{ at: "2026-12-15T00:00:00.000Z", chance: 0.5 }],
  });
  const b = createCaller({ baseUrl: cfg.baseUrl.toString().replace(/\/$/, ""), listing: cfg.listingId, key: bizplugKey, kid: "bizplug-test", handle, now: time.now, contract: "market/1" });
  assert.deepEqual((await b.call("GET", "/v1/markets?q=a")).json, { markets: [m] });
  assert.deepEqual((await b.call("GET", "/v1/markets/A")).json, { market: m });
  assert.deepEqual((await b.call("GET", "/v1/markets/A/history?outcome=A")).json, { market: "A", outcome: "A", points: [{ at: "2026-12-15T00:00:00.000Z", chance: 0.5 }] });
  for (const p of ["/v1/status", "/v1/markets", "/v1/markets/A", "/v1/markets/A/history?outcome=A"]) assert.equal((await b.call("GET", p, { signature: false })).status, 401, `${p}: signed even where REQUIRE_SIGNED_READS is off`);
  for (const p of ["/v1/markets/B", "/v1/markets/A/trade", "/v1/orders"]) assert.equal((await b.call("GET", p)).status, 404, p);
  for (const p of ["/v1/connect", "/v1/connect/token", "/v1/markets", "/v1/markets/A"]) assert.equal((await b.call("POST", p, { body: {} })).status, 404, p);
});

test("the contract's files agree with the kit", () => {
  const spec = JSON.parse(readFileSync(new URL("../contracts/market-1.openapi.json", import.meta.url), "utf8"));
  const page = readFileSync(new URL("../contracts/market-1.md", import.meta.url), "utf8");
  assert.match(spec.info.title, /\(DRAFT\)$/);
  assert.deepEqual(Object.keys(spec.paths), ["/v1/status", "/v1/markets", "/v1/markets/{id}", "/v1/markets/{id}/history"]);
  for (const p of Object.keys(spec.paths)) assert.ok(page.includes(p), p);
  for (const p of Object.values(spec.paths)) assert.deepEqual(Object.keys(p as object), ["get"]);
  assert.deepEqual(spec.components.schemas.Category.enum, [...MARKET_CATEGORIES]);
  assert.deepEqual(spec.components.schemas.Market.properties.shape.enum, [...MARKET_SHAPES]);
  for (const w of [...MARKET_CATEGORIES, ...MARKET_SHAPES]) assert.ok(page.includes(`\`${w}\``), w);
  for (const r of new Set(JSON.stringify(spec).match(/"#\/components\/[a-zA-Z]+\/[A-Za-z]+"/g))) {
    const [, , kind, key] = JSON.parse(r).split("/");
    assert.ok(spec.components[kind]?.[key], r);
  }
});
