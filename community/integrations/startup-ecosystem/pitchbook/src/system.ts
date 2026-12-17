/**
 * The client for PitchBook's API v2: the one file that is all about PitchBook. Each method is one question the
 * adapter asks, as PitchBook's own published reference (https://documenter.getpostman.com/view/5190535/TzCV1iRc)
 * describes it.
 *
 *   Base: https://api.pitchbook.com   Authentication: header `Authorization: PB-Token {API_KEY}`
 *   GET /companies/search                       ?companyNames=<names, pbIds, websites, tickers; exact; commas>&page&perPage
 *                                               { stats: { total, perPage, page, lastPage }, items: [{ companyId, companyName, website }] }
 *   GET /companies/{pbId}/bio                   { companyId, companyName: { formalName, ... }, hqLocation: { city, country, ... },
 *                                                 description, website, yearFounded, totalMoneyRaised: { amount, currency, estimated }, ... }
 *   GET /companies/{pbId}/industries            { industries: [{ industryGroup: { description }, primary }], verticals: [{ description }], ... }
 *   GET /companies/{pbId}/most-recent-financing { lastFinancingDate, lastFinancingStatus: { code }, lastFinancingSize: { amount, currency,
 *                                                 estimated }, lastFinancingDealType, lastFinancingDealType2, ... }
 *
 * Credits, in the reference's example of GET /calls/costs: a search 0, each of the other three 1 the first time and 0
 * for a refresh. A contract may say otherwise. Its example of GET /limits allows 25 credits a minute.
 * Errors: 401 the key, 402 no credits left, 403 an endpoint the contract does not include, 404, 429 the rate limit, 503.
 */
import { AdapterError, type FetchLike } from "../../../kit/src/index.ts";

const READ_TIMEOUT_MS = 5_000;
/** The page size in PitchBook's own example; its limit is not documented. */
export const SEARCH_PAGE = 25;
const MAX_SEARCH_PAGES = 4;

export const PB_ID = /^\d{4,9}-\d{2}$/;

export type Found = { id: string; name: string; website?: string };
export type Money = { amount: number; currency: string; estimated: boolean };
export type Bio = { description?: string; city?: string; country?: string; founded?: number; raised?: Money };
export type Sector = { group?: string; verticals: string[] };
export type Round = { type?: string; series?: string; date?: string; size?: Money };

/** PitchBook answered and gave nothing: what the caller does next depends on why. */
export class Refused extends AdapterError {
  readonly why: "credits" | "access" | "missing" | "limit" | "other";
  constructor(why: Refused["why"], message: string, retryAfter?: number) {
    super("upstream_unavailable", message, retryAfter);
    this.why = why;
  }
}

const record = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const described = (v: unknown) => (record(v) ? text(v.description) : undefined);
/** An answer that is not what the reference says is never guessed at: the call fails. */
const broken = (what: string) => new AdapterError("upstream_unavailable", `PitchBook's ${what} was not in the documented form.`);

function money(v: unknown): Money | undefined {
  if (!record(v) || typeof v.amount !== "number" || !Number.isFinite(v.amount) || v.amount <= 0) return undefined;
  if (typeof v.currency !== "string" || !/^[A-Z]{3}$/.test(v.currency)) return undefined;
  return { amount: v.amount, currency: v.currency, estimated: v.estimated === true };
}

export class PitchBookClient {
  private readonly deps: { api: string; fetch: FetchLike };
  private readonly apiKey: string;
  constructor(deps: { api: string; fetch: FetchLike }, apiKey: string) {
    this.deps = deps;
    this.apiKey = apiKey;
  }

  private async get(path: string, query?: URLSearchParams): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await this.deps.fetch(`${this.deps.api}${path}${query ? `?${query}` : ""}`, {
        method: "GET",
        headers: { authorization: `PB-Token ${this.apiKey}`, accept: "application/json" },
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
        // Never followed: the directory's key must not travel to another address.
        redirect: "manual",
      });
    } catch {
      throw new AdapterError("upstream_unavailable", "PitchBook did not answer in time.");
    }
    if (res.status === 401) throw new AdapterError("unauthorized", "PitchBook refused the saved API key; connect the directory again.");
    if (res.status === 402) throw new Refused("credits", "The PitchBook API credits are used up; ask your PitchBook account manager.");
    if (res.status === 403) throw new Refused("access", "The PitchBook API contract does not include this endpoint.");
    if (res.status === 404) throw new Refused("missing", "PitchBook has no such record.");
    if (res.status === 429) throw new Refused("limit", "PitchBook's rate limit was reached; try again in a minute.", 60);
    if (!res.ok) throw new Refused("other", `PitchBook answered ${res.status}.`);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new AdapterError("upstream_unavailable", "PitchBook's answer was not JSON.");
    }
    if (!record(body)) throw broken("answer");
    return body;
  }

  /** The companies that exactly match these PitchBook IDs or websites (Company Search). */
  async search(values: string[]): Promise<Found[]> {
    const out: Found[] = [];
    for (let page = 1; page <= MAX_SEARCH_PAGES; page++) {
      const r = await this.get("/companies/search", new URLSearchParams({ companyNames: values.join(","), page: String(page), perPage: String(SEARCH_PAGE) }));
      if (!Array.isArray(r.items) || !record(r.stats)) throw broken("company search");
      for (const x of r.items) {
        if (!record(x) || typeof x.companyId !== "string" || !PB_ID.test(x.companyId) || !text(x.companyName)) continue;
        out.push({ id: x.companyId, name: text(x.companyName)!, ...(text(x.website) ? { website: text(x.website) } : {}) });
      }
      if (typeof r.stats.lastPage !== "number" || page >= r.stats.lastPage) break;
    }
    return out;
  }

  /** What a company does, where and since when, and what it raised in total (Company Bio). */
  async bio(id: string): Promise<Bio> {
    const r = await this.get(`/companies/${id}/bio`);
    const hq = record(r.hqLocation) ? r.hqLocation : {};
    const raised = money(r.totalMoneyRaised);
    return {
      ...(text(r.description) ? { description: text(r.description) } : {}),
      ...(text(hq.city) ? { city: text(hq.city) } : {}),
      ...(text(hq.country) ? { country: text(hq.country) } : {}),
      ...(typeof r.yearFounded === "number" && Number.isInteger(r.yearFounded) ? { founded: r.yearFounded } : {}),
      ...(raised ? { raised } : {}),
    };
  }

  /** A company's primary industry group and its verticals (Company Industries). */
  async sector(id: string): Promise<Sector> {
    const r = await this.get(`/companies/${id}/industries`);
    const all = Array.isArray(r.industries) ? r.industries.filter(record) : [];
    const group = described((all.find((i) => i.primary === true) ?? all[0])?.industryGroup);
    const verticals = (Array.isArray(r.verticals) ? r.verticals : []).map(described).filter((v): v is string => Boolean(v));
    return { ...(group ? { group } : {}), verticals };
  }

  /** A company's last completed financing (Company Most Recent Financing); null when it is not completed, or there is none. */
  async round(id: string): Promise<Round | null> {
    const r = await this.get(`/companies/${id}/most-recent-financing`);
    // An announced, failed or cancelled deal is not money raised.
    if (!record(r.lastFinancingStatus) || r.lastFinancingStatus.code !== "COMP") return null;
    const size = money(r.lastFinancingSize);
    const date = text(r.lastFinancingDate);
    return {
      ...(described(r.lastFinancingDealType) ? { type: described(r.lastFinancingDealType) } : {}),
      ...(described(r.lastFinancingDealType2) ? { series: described(r.lastFinancingDealType2) } : {}),
      ...(date && /^\d{4}-\d{2}-\d{2}/.test(date) ? { date: date.slice(0, 10) } : {}),
      ...(size ? { size: { ...size, estimated: size.estimated || r.lastFinancingSizeStatus === "Estimated" } } : {}),
    };
  }
}
