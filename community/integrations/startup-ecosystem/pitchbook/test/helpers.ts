/**
 * A stand-in for PitchBook that answers `fetch` the way its published API reference does (src/system.ts lists the
 * calls), and the adapter wired to it, with BizPlug's side played by the kit's caller. No network and no account:
 * `npm test` and `npm run demo` run on this. Every company here is made up.
 */
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { MemoryKv, createCaller, type Env, type FetchLike, type Kv } from "../../../kit/src/index.ts";
import { RIGHTS, SHOW, createAdapter } from "../src/app.ts";

export const NOW = Date.parse("2027-03-01T12:00:00Z");
export const BASE = "https://pitchbook.adapter.example";
export const API = "https://api.pitchbook.com";
export const KEY = "secret-pitchbook-api-key";
/** The connect fields a directory enters, as the stand-in accepts them. */
export const FIELDS = {
  api_key: KEY,
  directory_name: "Riverside Startup Showcase",
  companies: "90001-11, https://www.ledgerly.example/about, https://my.pitchbook.com/profile/90003-33/company/profile",
  show: SHOW.funding as string,
  display_rights: RIGHTS.yes as string,
};

type Company = { id: string; name: string; website: string; description: string; founded: number; city: string; group: string; verticals: string[]; raised: unknown; round: unknown };
const usd = (amount: number, estimated = false) => ({ amount, currency: "USD", nativeAmount: amount, nativeCurrency: "USD", estimated });
const coded = (code: string, description: string) => ({ code, description });
const round = (status: string, date: string, size: unknown, type: string, series: string | null) => ({ lastFinancingDate: date, lastFinancingStatus: coded(status, status), lastFinancingSize: size, lastFinancingSizeStatus: "Actual", lastFinancingValuation: usd(99_000_000), lastFinancingDealType: coded("T", type), lastFinancingDealType2: series ? coded("S", series) : null });

export const COMPANIES: Company[] = [
  { id: "90001-11", name: "Clinicflow", website: "www.clinicflow.example", description: "Developer of <b>scheduling</b> software for clinics.", founded: 2023, city: "Charlotte", group: "Healthcare Technology Systems", verticals: ["HealthTech", "SaaS"], raised: usd(4_250_000), round: round("COMP", "2026-11-08", usd(3_000_000), "Seed Round", null) },
  { id: "90002-22", name: "Ledgerly", website: "www.ledgerly.example", description: "Provider of bookkeeping tools for small shops.", founded: 2022, city: "Raleigh", group: "Software", verticals: ["FinTech"], raised: usd(12_000_000, true), round: round("COMP", "2026-05-20", usd(9_500_000), "Early Stage VC", "Series A") },
  { id: "90003-33", name: "Tidepower", website: "tidepower.example", description: "Operator of tidal turbines.", founded: 2021, city: "Wilmington", group: "Energy Equipment", verticals: ["CleanTech"], raised: null, round: round("ANN", "2027-02-01", usd(7_000_000), "Seed Round", null) },
  // Not named by the directory: never shown.
  { id: "90004-44", name: "Elsewhere Labs", website: "www.elsewhere.example", description: "Scheduling software, on nobody's list.", founded: 2020, city: "Austin", group: "Software", verticals: ["SaaS"], raised: usd(1), round: null },
  // Two companies that share one website.
  { id: "90005-55", name: "Twin One", website: "www.twin.example", description: "One.", founded: 2020, city: "Austin", group: "Software", verticals: [], raised: null, round: null },
  { id: "90006-66", name: "Twin Two", website: "twin.example", description: "Two.", founded: 2020, city: "Austin", group: "Software", verticals: [], raised: null, round: null },
];

export type Call = { path: string; query: Record<string, string>; auth: string };
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** `on` may answer any call itself (an error, another shape). `companies` adds to the stand-in's. */
export function fakePitchBook(opts: { on?: (c: Call) => Response | undefined | Promise<Response | undefined>; companies?: Company[] } = {}) {
  const calls: Call[] = [];
  const all = [...COMPANIES, ...(opts.companies ?? [])];
  const fetch: FetchLike = async (url, init) => {
    const u = new URL(url);
    const call: Call = { path: u.pathname, query: Object.fromEntries(u.searchParams), auth: init.headers.authorization ?? "" };
    calls.push(call);
    const custom = await opts.on?.(call);
    if (custom) return custom;
    if (u.origin !== API || init.method !== "GET") return ok({ message: "No such call" }, 404);
    if (call.auth !== `PB-Token ${KEY}`) return ok({ message: "Please check your Authorization header value" }, 401);
    if (u.pathname === "/companies/search") {
      const asked = (call.query.companyNames ?? "").split(",");
      const hits = all.filter((c) => asked.includes(c.id) || asked.includes(c.website) || asked.includes(c.name));
      const perPage = Number(call.query.perPage ?? 25);
      const page = Number(call.query.page ?? 1);
      return ok({ stats: { total: hits.length, perPage, page, lastPage: Math.max(1, Math.ceil(hits.length / perPage)) }, items: hits.slice((page - 1) * perPage, page * perPage).map((c) => ({ companyId: c.id, companyName: c.name, website: c.website })) });
    }
    const one = /^\/companies\/([^/]+)\/(bio|industries|most-recent-financing)$/.exec(u.pathname);
    const c = one && all.find((x) => x.id === one[1]);
    if (!one || !c) return ok({ message: "No company found" }, 404);
    if (one[2] === "bio") return ok({ companyId: c.id, companyName: { formalName: c.name, alsoKnownAs: null, legalName: c.name, formerlyKnownAs: null }, hqLocation: { city: c.city, stateProvince: "North Carolina", postCode: "28202", country: "United States" }, description: c.description, website: c.website, employees: 12, yearFounded: c.founded, totalMoneyRaised: c.raised, pitchBookProfileLink: `https://my.pitchbook.com/profile/${c.id}/company/profile` });
    if (one[2] === "industries") return ok({ companyId: c.id, gecs: [], industries: [{ industrySector: coded("1", "Other"), industryGroup: coded("11", "Not primary"), industryCode: coded("111", "Other"), primary: false }, { industrySector: coded("2", "Sector"), industryGroup: coded("22", c.group), industryCode: coded("222", "Code"), primary: true }], verticals: c.verticals.map((v) => coded(v.toUpperCase(), v)), keywords: [], emergingSpaces: [] });
    return c.round ? ok({ companyId: c.id, ...(c.round as object) }) : ok({ message: "No company found" }, 404);
  };
  /** The calls made so far whose path contains `part`. */
  const to = (part: string) => calls.filter((c) => c.path.includes(part));
  return { fetch, calls, to };
}

/** The key that plays BizPlug's in these tests. */
const bizplugKey = generateKeyPairSync("ed25519").privateKey;

export const secrets = (): Env => ({
  ADAPTER_SIGNING_KEY: generateKeyPairSync("ed25519").privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
  CONNECTION_SECRET_KEY: randomBytes(32).toString("base64"),
});

/** A clock tests move by hand. */
export function clock(start = NOW) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

/** The adapter on the stand-in, and `bizplug` to call it as BizPlug does: every request signed, nothing on the network. */
export function makeApp(opts: { env?: Env; store?: Kv; system?: ReturnType<typeof fakePitchBook>; time?: ReturnType<typeof clock> } = {}) {
  const time = opts.time ?? clock();
  const system = opts.system ?? fakePitchBook();
  const store = opts.store ?? new MemoryKv(time.now);
  const trusted = createCaller({ baseUrl: BASE, listing: "pitchbook", key: bizplugKey, kid: "bizplug-test" });
  const env: Env = { ADAPTER_BASE_URL: BASE, ...secrets(), BIZPLUG_KEYS_JSON: JSON.stringify(trusted.jwks), ...opts.env };
  const made = createAdapter(env, { store, fetch: system.fetch, now: time.now });
  const bizplug = createCaller({ baseUrl: BASE, listing: made.cfg.listingId, key: bizplugKey, kid: "bizplug-test", handle: made.handle, now: time.now });
  const connect = async (fields: Record<string, string> = {}) => {
    const r = await bizplug.call("POST", "/v1/connect", { body: { fields: { ...FIELDS, ...fields } } });
    if (r.status !== 200) throw new Error(`connect answered ${r.status}: ${r.text}`);
    return r.json.connection_token as string;
  };
  return { ...made, env, system, store, time, bizplug, connect };
}
