/**
 * The client for a host's own booking system: one that offers these four calls on an https address the host gives
 * when connecting (`api_base`), with the host's API key in the query (`apikey`).
 *
 *   GET {api_base}/listings?apikey=            [ { sourceId, name, alias, sleeps, bedrooms, bathrooms, isActive,
 *                                                  directBookingUrl, Summary, Photos: [ { Photo, URL } ], Rules,
 *                                                  MinNightsStay, ... } ]   every home
 *   GET {api_base}/rates?apikey=&propertyid=&mindate=&maxdate=
 *                                              [ { PropertyId, Date, Price, MinNights } ]   both dates included;
 *                                                  Price is the base nightly rate in the major unit. Every day may
 *                                                  have a row, booked or not: availability is not read from it.
 *   GET {api_base}/quote?apikey=&propertyid=&check_in=&check_out=
 *                                              { schema: 1, status: "quoted", propertyId, checkIn, checkOut, nights,
 *                                                  currency, baseRent, discount: { type, amount } | null,
 *                                                  rentAfterDiscount, cleaningFee, taxes: { <name>: amount, total },
 *                                                  total, roundingAdjustment }
 *                                              errors: { schema: 1, status: "error", error, message } with
 *                                                  400 invalid_request (dates it will not take: a booked or past
 *                                                  night), 401 invalid_api_key, 404 property_not_found,
 *                                                  409 stay_unavailable (the stay breaks a booking rule, such as the
 *                                                  minimum stay)
 *   GET {api_base}/ecbo/{propertyId}           iCalendar of the reserved stays (no key): DTSTART;VALUE=DATE and
 *                                                  DTEND;VALUE=DATE, the end not included. An event marked
 *                                                  STATUS:CANCELLED was cancelled, so its nights are free
 *
 * The quote is the price the host's own website charges, so it is signed as it is and never added up here.
 */
import { AdapterError, dayNumber, isoDay, type FetchLike } from "../../../kit/src/index.ts";

/** BizPlug waits 8 seconds for a read call; the kit answers 503 a little before that. The home list can be large. */
const LIST_TIMEOUT_MS = 6_000;
const READ_TIMEOUT_MS = 4_000;
/** A failed read is tried again only when it failed within this long: the second try must fit in BizPlug's 8 s. */
const RETRY_WITHIN_MS = 2_500;
/**
 * At most this many calls to the business's API at once, from this process. BizPlug asks for up to 20 calendars at
 * the same moment, two calls each; a host's own server may not take a burst of 40.
 */
const MAX_IN_FLIGHT = 8;
const RECONNECT = "The booking system refused the saved API key; connect again with a valid key.";

/** Runs `task` when fewer than MAX_IN_FLIGHT calls are running; the others wait their turn in order. */
const waiting: (() => void)[] = [];
let running = 0;
export async function gate<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_IN_FLIGHT) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await task();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** One home as the listings call writes it (only what the adapter uses). */
export type Home = {
  id: number;
  name: string;
  active: boolean;
  sleeps: number | null;
  bedrooms?: number;
  bathrooms?: number;
  summary: string;
  page: string | null;
  photos: string[];
  minNights?: number;
  pets?: boolean;
};
/** One day of a home's rates: the base nightly price (in the major unit) and the minimum stay. */
export type RateDay = { price: unknown; minNights: unknown };
/** A complete stay quote, as the quote call answers it. */
export type Quote = {
  propertyId: unknown;
  checkIn: unknown;
  checkOut: unknown;
  currency: unknown;
  baseRent: unknown;
  discount: { type: unknown; amount: unknown } | null;
  cleaningFee: unknown;
  taxes: Record<string, unknown>;
  total: unknown;
  roundingAdjustment: unknown;
};
/** The quote call said no: why, in its own words. */
export type QuoteRefusal = { refused: "invalid_dates" | "breaks_rules" | "no_property" };

const record = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
/** An answer that is not in the form this file describes is never guessed at: the call fails, and BizPlug falls back. */
const broken = (what: string) => new AdapterError("upstream_unavailable", `The booking system's ${what} was not in the expected form.`);
const idOf = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : v;
  return Number.isSafeInteger(n) && (n as number) > 0 ? (n as number) : null;
};
const whole = (v: unknown): number | undefined => {
  const n = typeof v === "string" && /^\d{1,4}$/.test(v) ? Number(v) : v;
  return Number.isInteger(n) && (n as number) >= 0 ? (n as number) : undefined;
};
/** The common HTML entities of a text field, as characters (the kit's `plain` removes tags, not entities). */
const entities = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " })[e] ?? "");
const https = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s]+$/.test(v) ? v : null);

/** One home of the listings call, or null when it has no id or name. */
export function homeOf(v: unknown): Home | null {
  if (!record(v)) return null;
  const id = idOf(v.sourceId);
  const name = typeof v.alias === "string" && v.alias.trim() ? v.alias : v.name;
  if (id === null || typeof name !== "string" || !name.trim()) return null;
  const sleeps = whole(v.sleeps);
  const photos = Array.isArray(v.Photos)
    ? v.Photos.filter(record)
        .sort((a, b) => (Number(a.Photo) || 0) - (Number(b.Photo) || 0))
        .map((p) => https(p.URL))
        .filter((u): u is string => u !== null)
    : [];
  const rules = record(v.Rules) ? v.Rules : {};
  return {
    id,
    name: name.trim(),
    active: v.isActive !== false,
    sleeps: sleeps && sleeps > 0 ? sleeps : null,
    ...(whole(v.bedrooms) !== undefined ? { bedrooms: whole(v.bedrooms) } : {}),
    ...(whole(v.bathrooms) !== undefined ? { bathrooms: whole(v.bathrooms) } : {}),
    summary: typeof v.Summary === "string" ? entities(v.Summary) : "",
    page: https(v.directBookingUrl),
    photos,
    ...(whole(v.MinNightsStay) ? { minNights: whole(v.MinNightsStay) } : {}),
    ...(rules.Pets === "Y" ? { pets: true } : rules.Pets === "N" ? { pets: false } : {}),
  };
}

/** The host's API address, and how to reach it. */
export type ClientDeps = { api: string; fetch: FetchLike };

export class DirectClient {
  private readonly deps: ClientDeps;
  private readonly apiKey: string;
  constructor(deps: ClientDeps, apiKey: string) {
    this.deps = deps;
    this.apiKey = apiKey;
  }

  /**
   * One GET. It ends in one of three ways:
   *   - the answer, its status and its text;
   *   - the key was refused: `unauthorized` (401);
   *   - it is not known what the system would say: no answer in time, a 5xx.
   * Other 4xx answers are returned to the caller, which reads them (the Quote API says no with a 4xx).
   */
  private async get(path: string, query: [string, string][], keyed: boolean, timeoutMs = READ_TIMEOUT_MS): Promise<{ status: number; text: string }> {
    const started = Date.now();
    try {
      return await gate(() => this.once(path, query, keyed, timeoutMs));
    } catch (e) {
      // Every call here only reads, so one that failed quickly (a 5xx, a dropped connection) is asked once more
      // while BizPlug is still waiting. A refused key, or a call that already used its time, is not.
      if (!(e instanceof AdapterError) || e.code !== "upstream_unavailable" || Date.now() - started > RETRY_WITHIN_MS) throw e;
      return gate(() => this.once(path, query, keyed, Math.min(timeoutMs, READ_TIMEOUT_MS)));
    }
  }

  private async once(path: string, query: [string, string][], keyed: boolean, timeoutMs: number): Promise<{ status: number; text: string }> {
    const q = new URLSearchParams(keyed ? [["apikey", this.apiKey], ...query] : query).toString();
    let res: Response;
    try {
      res = await this.deps.fetch(`${this.deps.api}${path}${q ? `?${q}` : ""}`, {
        method: "GET",
        headers: { accept: keyed ? "application/json" : "text/calendar" },
        signal: AbortSignal.timeout(timeoutMs),
        // Never followed: the key is in the address and must not travel to another one.
        redirect: "manual",
      });
    } catch {
      throw new AdapterError("upstream_unavailable", "The booking system did not answer in time.");
    }
    if (res.status === 401 || res.status === 403) throw new AdapterError("unauthorized", RECONNECT);
    if (res.status >= 500 || res.status < 200 || (res.status >= 300 && res.status < 400)) throw new AdapterError("upstream_unavailable", `The booking system answered ${res.status}.`);
    try {
      return { status: res.status, text: await res.text() };
    } catch {
      throw new AdapterError("upstream_unavailable", "The booking system did not finish its answer.");
    }
  }

  private async getJson(path: string, query: [string, string][], timeoutMs?: number): Promise<{ status: number; body: unknown }> {
    const r = await this.get(path, query, true, timeoutMs);
    try {
      return { status: r.status, body: JSON.parse(r.text) };
    } catch {
      throw new AdapterError("upstream_unavailable", "The booking system's answer was not JSON.");
    }
  }

  /** Every home of the business. A home without an id or a name is left out. */
  async homes(): Promise<Home[]> {
    const r = await this.getJson("/listings", [], LIST_TIMEOUT_MS);
    if (r.status !== 200 || !Array.isArray(r.body)) throw broken("list of homes");
    return r.body.map(homeOf).filter((h): h is Home => h !== null);
  }

  /** The days of one home, `from` to `to` (both included), by date. A day the API left out is not in it. */
  async rates(id: number, from: string, to: string): Promise<Map<string, RateDay>> {
    const r = await this.getJson("/rates", [["propertyid", String(id)], ["mindate", from], ["maxdate", to]]);
    if (r.status !== 200 || !Array.isArray(r.body)) throw broken("rates");
    const days = new Map<string, RateDay>();
    for (const d of r.body) {
      if (!record(d) || idOf(d.PropertyId) !== id || typeof d.Date !== "string") continue;
      days.set(d.Date.slice(0, 10), { price: d.Price, minNights: d.MinNights });
    }
    return days;
  }

  /** The complete price of one stay, or why the system will not price it. */
  async quote(id: number, checkIn: string, checkOut: string): Promise<Quote | QuoteRefusal> {
    const r = await this.getJson("/quote", [["propertyid", String(id)], ["check_in", checkIn], ["check_out", checkOut]]);
    const b = record(r.body) ? r.body : {};
    if (r.status === 200 && b.status === "quoted") {
      if (!record(b.taxes)) throw broken("quote");
      const d = b.discount;
      return {
        propertyId: b.propertyId,
        checkIn: b.checkIn,
        checkOut: b.checkOut,
        currency: b.currency,
        baseRent: b.baseRent,
        discount: record(d) ? { type: d.type, amount: d.amount } : null,
        cleaningFee: b.cleaningFee,
        taxes: b.taxes,
        total: b.total,
        roundingAdjustment: b.roundingAdjustment ?? 0,
      };
    }
    if (r.status === 409 && b.error === "stay_unavailable") return { refused: "breaks_rules" };
    if (r.status === 404 && b.error === "property_not_found") return { refused: "no_property" };
    if (r.status === 400 && b.error === "invalid_request") return { refused: "invalid_dates" };
    throw broken("quote");
  }

  /** The reserved stays of one home (its iCalendar feed, which needs no key). */
  async reserved(id: number): Promise<{ start: string; end: string }[]> {
    const r = await this.get(`/ecbo/${id}`, [], false);
    if (r.status !== 200) throw broken("calendar of reserved dates");
    return reservedStays(r.text);
  }
}

/**
 * The reserved stays of an iCalendar text: one { start, end } per VEVENT, dates as YYYY-MM-DD, `end` not included.
 * A date-time is read as the date it writes, whatever its zone or offset (24:00 is the end of its day, so the day is
 * taken). An event without an end takes one day, and one with a DURATION the whole days it names. An event marked
 * cancelled (STATUS:CANCELLED) is left out: a cancelled reservation is not a stay.
 *
 * What cannot be read makes the whole feed unreadable: an event with no start, a date that is not one, an end before
 * its start, a duration with hours, a recurring event; a text that does not begin with BEGIN:VCALENDAR (an error
 * page that mentions it); and a feed that stops before END:VCALENDAR, inside an event or between two, since the
 * reservations after the cut are not known. A night is never offered on a calendar only partly understood.
 */
export function reservedStays(ics: string): { start: string; end: string }[] {
  const unreadable = () => broken("calendar of reserved dates");
  /** A property's name, whatever its case (RFC 5545 reads names without one). */
  const nameOf = (line: string) => /^([A-Za-z0-9-]+)/.exec(line)?.[1].toUpperCase() ?? "";
  /** What follows the first colon: the parameters, when there are any, come before it. */
  const valueOf = (line: string) => (line.includes(":") ? line.slice(line.indexOf(":") + 1).trim() : "");
  // A byte-order mark goes, then lines folded by RFC 5545 (a line break, then a space or a tab) are joined, and empty
  // lines are skipped.
  const lines = ics.replace(/^\uFEFF/, "").replace(/\r\n[ \t]|\n[ \t]|\r[ \t]/g, "").split(/\r\n|\n|\r/).map((line) => line.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  if (nameOf(first) !== "BEGIN" || valueOf(first).toUpperCase() !== "VCALENDAR") throw unreadable();
  /** A DATE or DATE-TIME value as the date it writes; null for anything else, a 30 February included. */
  const dateOf = (value: string) => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T\d{6}(?:Z|[+-]\d{4})?)?$/i.exec(value);
    const date = m ? `${m[1]}-${m[2]}-${m[3]}` : "";
    if (!date || Number.isNaN(dayNumber(date))) return null;
    // 24:00 is midnight at the end of the day, which is the next day's first moment.
    return /^T24/i.test(value.slice(8)) ? isoDay(dayNumber(date) + 1) : date;
  };
  /** A DURATION value (P3D, P1W, P1W2D) as whole days; null when it is not a number of nights (hours in it). */
  const daysOf = (value: string) => {
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+S)?)?$/i.exec(value);
    return m && !/T/i.test(value) ? 7 * Number(m[1] ?? 0) + Number(m[2] ?? 0) : null;
  };
  const out: { start: string; end: string }[] = [];
  let event: { start?: string; end?: string; duration?: number; status?: string } | null = null;
  /** A component inside the event (its alarm) is open: its lines are not the event's. */
  let inside = 0;
  let ended = false;
  for (const line of lines) {
    const name = nameOf(line);
    const value = valueOf(line).toUpperCase();
    if (name === "END" && value === "VCALENDAR") ended = true;
    else if (name === "BEGIN") {
      if (event) inside++;
      else if (value === "VEVENT") event = {};
    } else if (name === "END") {
      if (!event) continue;
      if (inside) inside--;
      else {
        if (value !== "VEVENT" || !event.start) throw unreadable();
        if (event.status !== "CANCELLED") {
          // RFC 5545: an event with neither DTEND nor DURATION takes one day.
          const end = event.end ?? isoDay(dayNumber(event.start) + Math.max(1, event.duration ?? 0));
          if (!(dayNumber(end) >= dayNumber(event.start))) throw unreadable();
          out.push({ start: event.start, end });
        }
        event = null;
      }
    } else if (event && !inside) {
      if (name === "DTSTART" || name === "DTEND") {
        const date = dateOf(value);
        if (!date) throw unreadable();
        event[name === "DTSTART" ? "start" : "end"] = date;
      } else if (name === "DURATION") {
        const days = daysOf(value);
        if (days === null) throw unreadable();
        event.duration = days;
      } else if (name === "STATUS") event.status = value;
      // A recurring event reserves nights the feed does not list, so none of it is read.
      else if (name === "RRULE" || name === "RDATE") throw unreadable();
    }
  }
  // A feed that stopped early may have lost an event's end, or the reservations after the cut.
  if (!ended || event) throw unreadable();
  return out;
}
