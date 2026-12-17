/**
 * The track/1 adapter for PitchBook (DRAFT contract: track-1.md in the kit's contracts).
 *
 * For startup directories, accelerators and funds that have their own PitchBook API contract. The directory names its
 * startups when it connects (their PitchBook IDs or websites, at most MAX_COMPANIES); the adapter publishes those and
 * no other PitchBook company, whatever is searched for.
 *
 * - directory: each startup's name, website, sector and description, with its year, city and verticals, and, where the
 *   directory chose so, what it raised in total and its last completed round. Every description says it is
 *   PitchBook's. No person, no contact detail, no valuation is asked for.
 * - lookup, request: PitchBook holds neither the directory's records nor its inbox. /v1/organization names no verifier
 *   and no kind of request, so BizPlug keeps its own; called all the same, a lookup is NOT_FOUND and a request 409.
 *
 * Credits are the directory's money. Names and websites come from Company Search, which costs none in PitchBook's
 * example. The rest is read once per startup and kept READ_FOR_MS in this process's memory, never in a store: first
 * every profile, then every sector, then every round. When PitchBook says stop (its rate limit, no credits), what was
 * read is shown, the others appear by name and website, and reading goes on at a later call.
 */
import {
  AdapterError,
  DIRECTORY_PAGE,
  NOT_FOUND,
  bad,
  cap,
  createKit,
  createTrackApp,
  json,
  plain,
  publicHttps,
  readDirectoryQuery,
  readLookup,
  type AdapterModule,
  type Conn,
  type Env,
  type FetchLike,
  type Kv,
} from "../../../kit/src/index.ts";
import { loadConfig } from "./config.ts";
import { PB_ID, PitchBookClient, Refused, SEARCH_PAGE, type Bio, type Found, type Money, type Round, type Sector } from "./system.ts";

/** A connection: what the directory gave when it connected, sealed inside the token BizPlug holds. */
export type Connection = {
  apiKey: string;
  /** The directory's name, and its site. */
  name: string;
  website?: string;
  /** The startups it lists, as PitchBook IDs. */
  ids: string[];
  /** Whether total raised and the last round are shown. */
  funding: boolean;
};
type Connected = Conn<Connection>;
export type Deps = { store?: Kv; fetch?: FetchLike; now?: () => number };

/** BizPlug reads at most three pages of 20 for one search. */
export const MAX_COMPANIES = 60;
export const SHOW = { profile: "Profile only", funding: "Profile and funding" } as const;
export const RIGHTS = { yes: "Yes, our PitchBook contract allows it", no: "No, or not sure" } as const;

/** Names and websites are read again after an hour, so a key that ended stops showing; the rest after a day. */
const NAMES_FOR_MS = 3600_000;
const READ_FOR_MS = 24 * 3600_000;
/** How long a directory answer waits for profiles still being read: BizPlug gives a read 8 seconds. */
const WAIT_MS = 4_000;
const PARALLEL = 4;
const MAX_CACHED = 200;
/** How long nothing more is asked for after PitchBook said stop. */
const PAUSE_MS = { limit: 60_000, credits: 3600_000, other: 60_000 } as const;

type Details = { bio?: Bio; sector?: Sector; round?: Round | null };
type Part = keyof Details;
type Kept = {
  names?: { at: number; found: Found[] };
  details: Map<string, { [P in Part]?: { at: number; v: Details[P] } }>;
  /** Parts the contract does not include (403), and until when that is believed. */
  barred: Map<Part, number>;
  pausedUntil: number;
  reading?: Promise<void>;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64) || "other";
const words = (s: string | undefined) => (s ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const hostOf = (s: string) => s.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:]/)[0].replace(/^www\./, "").replace(/\.$/, "");
const chunks = <T>(all: T[], size: number) => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));

/** USD 4.2M; "about" where PitchBook estimates it. */
export function shortMoney(m: Money): string {
  // 999,960 rounds up to 1M, not to 1000K.
  const step = ([[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const).find(([n]) => m.amount >= n * 0.99995);
  const n = step ? `${Math.round((m.amount / step[0]) * 10) / 10}${step[1]}` : String(Math.round(m.amount));
  return `${m.estimated ? "about " : ""}${m.currency} ${n}`;
}

/** One startup named at connect: a PitchBook ID, a PitchBook profile link (its ID), or a website's host. */
function readCompany(entry: string): { id: string } | { host: string } {
  if (PB_ID.test(entry)) return { id: entry };
  const host = hostOf(entry);
  if (host === "pitchbook.com" || host.endsWith(".pitchbook.com")) {
    const id = /\/(\d{4,9}-\d{2})(?:[/?#]|$)/.exec(entry)?.[1];
    if (id) return { id };
  } else if (/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(host)) return { host };
  throw bad(`"${plain(entry, 60)}" is not a PitchBook ID (such as 12345-67) or a website.`);
}

/** The listing's text: PitchBook's description, cut so the facts and the source always fit. */
function describe(d: Details, funding: boolean): string | undefined {
  if (!d.bio && !d.sector && !d.round) return undefined;
  const facts: string[] = [];
  if (d.bio?.founded) facts.push(`Founded ${d.bio.founded}.`);
  const place = [d.bio?.city, d.bio?.country].filter(Boolean).join(", ");
  if (place) facts.push(`Based in ${plain(place, 60)}.`);
  if (d.sector?.verticals.length) facts.push(`Verticals: ${d.sector.verticals.slice(0, 3).map((v) => plain(v, 30)).join(", ")}.`);
  if (funding && d.bio?.raised) facts.push(`Raised ${shortMoney(d.bio.raised)} in total.`);
  if (funding && d.round) {
    const [y, m] = (d.round.date ?? "").split("-");
    const kind = d.round.type && d.round.series ? `${plain(d.round.type, 40)} (${plain(d.round.series, 30)})` : plain(d.round.type ?? d.round.series, 40);
    const round = [kind, y && MONTHS[Number(m) - 1] ? `${MONTHS[Number(m) - 1]} ${y}` : "", d.round.size ? shortMoney(d.round.size) : ""].filter(Boolean);
    if (round.length) facts.push(`Last round: ${round.join(", ")}.`);
  }
  facts.push("Source: PitchBook.");
  const end = facts.join(" ");
  return [plain(d.bio?.description, 499 - end.length), end].filter(Boolean).join(" ");
}

export function createAdapter(env: Env, deps: Deps = {}) {
  const cfg = loadConfig(env);
  const kit = createKit<Connection>(cfg, deps);
  const { now } = kit;
  const client = (conn: { apiKey: string }) => new PitchBookClient({ api: cfg.api, fetch: kit.fetch }, conn.apiKey);
  const labelOf = (c: Connection) => cap(`PitchBook: ${plain(c.name, 80)} (${c.ids.length} ${c.ids.length === 1 ? "startup" : "startups"})`, 120);

  const memory = new Map<string, Kept>();
  function keptFor(conn: Connected): Kept {
    let k = memory.get(conn.id);
    if (!k) {
      if (memory.size >= MAX_CACHED) memory.delete(memory.keys().next().value!);
      memory.set(conn.id, (k = { details: new Map(), barred: new Map(), pausedUntil: 0 }));
    }
    return k;
  }

  // ---------- connecting ----------

  /** stay/1 §10, `fields`: the key and every startup are checked with PitchBook before a token is handed out. */
  async function connect(body: Record<string, unknown>) {
    const f = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? (body.fields as Record<string, unknown>) : {};
    const field = (k: string) => (typeof f[k] === "string" ? (f[k] as string).trim() : "");
    const apiKey = field("api_key");
    // Printable characters only: the key goes into a request header.
    if (!apiKey || apiKey.length > 512 || /[^\x21-\x7e]/.test(apiKey)) throw bad("A PitchBook API key is required.");
    const name = plain(field("directory_name"), 80);
    if (!name) throw bad("directory_name is required: what your startup directory is called.");
    const site = field("website");
    const website = site ? publicHttps(site, 300) : null;
    if (site && !website) throw bad("website must be an https address.");
    const show = field("show");
    if (show !== SHOW.profile && show !== SHOW.funding) throw bad(`show must be "${SHOW.profile}" or "${SHOW.funding}".`);
    // PitchBook licenses its data; showing it to the public is the directory's to have agreed, not this adapter's to assume.
    if (field("display_rights") !== RIGHTS.yes) throw bad("The plugin shows this data to the public. Ask your PitchBook account manager whether your contract allows that, then connect.");

    const entries = [...new Set(field("companies").split(/[\s,;]+/).filter(Boolean))];
    if (!entries.length) throw bad("companies is required: the PitchBook IDs or websites of the startups you list.");
    if (entries.length > MAX_COMPANIES) throw bad(`At most ${MAX_COMPANIES} startups can be listed; ${entries.length} were given.`);
    const asked = entries.map(readCompany);
    const ids = await resolve(client({ apiKey }), asked);
    const conn: Connected = { id: kit.tokens.newId(), apiKey, name, ...(website ? { website: website.toString() } : {}), ids, funding: show === SHOW.funding };
    return json(200, { connection_token: kit.tokens.issue(conn), label: labelOf(conn) });
  }

  /** The PitchBook ID of every startup named, each exactly one company, or an error that says which is not. */
  async function resolve(pb: PitchBookClient, asked: ({ id: string } | { host: string })[]): Promise<string[]> {
    const ids = asked.flatMap((a) => ("id" in a ? [a.id] : []));
    const hosts = asked.flatMap((a) => ("host" in a ? [a.host] : []));
    const found: Found[] = [];
    try {
      for (const part of chunks(ids, SEARCH_PAGE)) found.push(...(await pb.search(part)));
      // The match is exact, and PitchBook writes most websites with www.
      for (const part of chunks(hosts, Math.floor(SEARCH_PAGE / 2))) found.push(...(await pb.search(part.flatMap((h) => [h, `www.${h}`]))));
    } catch (e) {
      if (e instanceof AdapterError && e.code === "unauthorized") throw bad("PitchBook does not accept this API key.");
      if (e instanceof Refused && e.why === "access") throw bad("This key's PitchBook contract does not include Company Search, which the adapter needs.");
      throw e;
    }
    const missing: string[] = [];
    const out = asked.map((a) => {
      const hits = [...new Map(found.filter((c) => ("id" in a ? c.id === a.id : c.website && hostOf(c.website) === a.host)).map((c) => [c.id, c])).values()];
      if (hits.length > 1) throw bad(`${"host" in a ? a.host : a.id} is several companies in PitchBook: ${hits.slice(0, 4).map((c) => `${c.id} ${plain(c.name, 40)}`).join(", ")}. Give the ID of the one you list.`);
      if (!hits.length) missing.push("id" in a ? a.id : a.host);
      return hits[0]?.id ?? "";
    });
    if (missing.length) throw bad(`PitchBook has no company for: ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? ` and ${missing.length - 8} more` : ""}. Check it, or give its PitchBook ID.`);
    return [...new Set(out)];
  }

  // ---------- reading ----------

  /** track/1 §1: the Test button. It asks PitchBook (a search), so a key that stopped working shows here (401). */
  async function status(conn: Connected) {
    await client(conn).search(conn.ids.slice(0, 1));
    return json(200, { ok: true, label: labelOf(conn), billing: { state: "free" } });
  }

  /** track/1 §3: the directory. No verifier and no kind of request: BizPlug keeps its own look-ups and requests. */
  async function organization(conn: Connected) {
    return json(200, {
      name: cap(conn.name, 120),
      website: conn.website ?? null,
      timezone: null,
      currency: null,
      levels: [],
      request_kinds: [],
      lookup: { reference_label: "Reference", verifiers: [] },
      directory: true,
      events: false,
      payments: "Nothing is paid through BizPlug.",
    });
  }

  /** The directory's startups by name, as PitchBook has them now. One that PitchBook no longer has is left out. */
  async function startups(conn: Connected, kept: Kept): Promise<Found[]> {
    if (kept.names && now() - kept.names.at < NAMES_FOR_MS) return kept.names.found;
    const all: Found[] = [];
    for (const part of chunks(conn.ids, SEARCH_PAGE)) all.push(...(await client(conn).search(part)));
    const found = [...new Map(all.filter((c) => conn.ids.includes(c.id)).map((c) => [c.id, c])).values()].sort((a, b) => a.name.localeCompare(b.name));
    kept.names = { at: now(), found };
    return found;
  }

  const fresh = <P extends Part>(kept: Kept, id: string, part: P): { v: Details[P] } | undefined => {
    const at = kept.details.get(id)?.[part] as { at: number; v: Details[P] } | undefined;
    return at && now() - at.at < READ_FOR_MS ? at : undefined;
  };

  /** Reads what is not yet known, one reading at a time per connection, until done or until PitchBook says stop. */
  function readOn(conn: Connected, kept: Kept, all: Found[]): Promise<void> {
    if (kept.reading) return kept.reading;
    if (now() < kept.pausedUntil) return Promise.resolve();
    const parts: Part[] = conn.funding ? ["bio", "sector", "round"] : ["bio", "sector"];
    const todo = parts.flatMap((part) => ((kept.barred.get(part) ?? 0) > now() ? [] : all.filter((c) => !fresh(kept, c.id, part)).map((c) => ({ part, id: c.id }))));
    if (!todo.length) return Promise.resolve();
    const pb = client(conn);
    let stopped = false;
    const worker = async () => {
      for (let next = todo.shift(); next && !stopped; next = todo.shift()) {
        const { part, id } = next;
        if ((kept.barred.get(part) ?? 0) > now()) continue;
        let v: Details[Part];
        try {
          v = await pb[part](id);
        } catch (e) {
          if (e instanceof Refused && e.why === "access") {
            kept.barred.set(part, now() + READ_FOR_MS);
            continue;
          }
          if (!(e instanceof Refused && e.why === "missing")) {
            stopped = true;
            kept.pausedUntil = now() + PAUSE_MS[e instanceof Refused && (e.why === "limit" || e.why === "credits") ? e.why : "other"];
            return;
          }
          // PitchBook has nothing here: known, so it is not asked for again today.
        }
        kept.details.set(id, { ...kept.details.get(id), [part]: { at: now(), v } });
      }
    };
    const reading = Promise.all(Array.from({ length: PARALLEL }, worker)).then(() => void (kept.reading = undefined));
    return (kept.reading = reading);
  }

  /** track/1 §4: the startups the directory named, and only those. */
  async function directory(conn: Connected, url: URL) {
    const q = readDirectoryQuery(url);
    const kept = keptFor(conn);
    const all = await startups(conn, kept);
    // Reading goes on after a slow answer; the next call shows what came in.
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([readOn(conn, kept, all), new Promise<void>((done) => (timer = setTimeout(done, WAIT_MS)))]);
    clearTimeout(timer);

    const listings = all.map((c) => {
      const d: Details = { bio: fresh(kept, c.id, "bio")?.v, sector: fresh(kept, c.id, "sector")?.v, round: fresh(kept, c.id, "round")?.v };
      const host = c.website ? hostOf(c.website) : "";
      const website = host ? publicHttps(/^https?:/i.test(c.website!) ? c.website!.replace(/^http:/i, "https:") : `https://${c.website}`, 300) : null;
      const category = plain(d.sector?.group, 80);
      const description = describe(d, conn.funding);
      // The id is a keyed hash, never the PitchBook ID (track/1 §2.2).
      return { id: `s_${kit.secrets.name("startup", conn.id, c.id).slice(0, 22)}`, name: plain(c.name, 120), ...(category ? { category } : {}), ...(description ? { description } : {}), ...(website ? { website: website.toString() } : {}) };
    });
    const counts = new Map<string, { id: string; label: string; count: number }>();
    for (const l of listings) if (l.category) {
      const id = slug(l.category);
      const at = counts.get(id);
      if (at) at.count++;
      else counts.set(id, { id, label: l.category, count: 1 });
    }
    const tokens = words(q.q);
    const hits = listings.filter((l) => {
      if (q.category && (!l.category || slug(l.category) !== q.category)) return false;
      const has = [l.name, l.category, l.description].flatMap(words);
      return tokens.every((t) => has.some((w) => w.startsWith(t) || (t.length > 3 && w.startsWith(t.replace(/s$/, "")))));
    });
    return json(200, { total: hits.length, page: q.page, pages: Math.max(1, Math.ceil(hits.length / DIRECTORY_PAGE)), categories: [...counts.values()], listings: hits.slice((q.page - 1) * DIRECTORY_PAGE, q.page * DIRECTORY_PAGE) });
  }

  // ---------- what PitchBook does not hold ----------

  async function lookup(_conn: Connected, body: Record<string, unknown>) {
    readLookup(body);
    return json(200, NOT_FOUND);
  }
  async function submit(): Promise<Response> {
    throw new AdapterError("unavailable", "PitchBook takes no requests for a directory; contact the directory itself.");
  }
  async function requestState(): Promise<Response> {
    throw new AdapterError("not_found", "No such request on this connection.");
  }

  const handle = createTrackApp<Connection>(kit, {
    connect,
    // After DELETE /v1/connect: the kit has ended the token on every instance; this forgets what was read for it.
    disconnected: (conn) => void memory.delete(conn.id),
    status,
    organization,
    directory,
    lookup,
    submit,
    requestState,
    withdraw: requestState,
  });
  return { handle, cfg, kit, contract: "track/1" };
}

/** The adapter as a server runs it, alone or beside others (the kit's server.ts). */
export const adapter: AdapterModule = { id: "pitchbook", create: (env, deps) => createAdapter(env, deps) };
