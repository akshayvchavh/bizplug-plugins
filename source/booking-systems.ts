// No imports: this file is copied to the public repository (source/booking-systems.ts), where
// booking-systems/check-booking-system.ts runs it on its own.
/**
 * Booking systems (plugin 0.151.0, `bookingSystems`): how a booking system writes the link to its own booking page,
 * so a business that books and pays on that system's page (booking-site.ts) gives only its own values: its account,
 * each home's id in the system, and its add-ons. One file per system, in `booking-systems/` of the public repository;
 * the built-in ones are below, and the site reads the others from the repository (booking-systems-remote.ts).
 *
 * A file is data, never code: every value is checked here, nothing in it is run, and a business's values are put in
 * only where the file's own placeholders and parameter names say. There are no regular expressions in a file: a value
 * is one of a few kinds (VALUE_KINDS), each with a fixed check.
 *
 * Nothing about a business is in a file: its account, homes and add-ons are saved in the portal.
 */

/** The kinds a business's value can be, each with a fixed check. */
export const VALUE_KINDS = {
  digits: { test: /^[0-9]{1,20}$/, says: "digits only" },
  // Up to 120: a page name of a WordPress site (WP Booking System) is often a whole sentence.
  slug: { test: /^[a-z0-9][a-z0-9-]{0,119}$/, says: "lower-case letters, digits and hyphens" },
  code: { test: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/, says: "letters, digits, hyphens, dots and underscores" },
  currency: { test: /^[A-Z]{3}$/, says: "a three-letter currency code, such as USD" },
  /** A booking site's own host name, such as book.example.com: only ever the whole host of the address. */
  host: { test: /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/, says: "a host name in lower case, such as book.example.com, without https://" },
} as const;
export type ValueKind = keyof typeof VALUE_KINDS;

/** One value a business gives for the whole site: put in the address as {key}, or sent as the query parameter `param`. */
export type BookingSystemField = { key: string; label: string; hint: string; kind: ValueKind; example: string; param?: string; optional?: boolean };

export type BookingSystem = {
  /** The file's name without .json: lower case, digits and hyphens. */
  id: string;
  name: string;
  /** "1.0.0" style; a file without one reads as 1.0.0. */
  version?: string;
  description: string;
  author: string;
  authorUrl?: string;
  github?: string;
  /** The system's own website. */
  site: string;
  /**
   * The booking page, https, with {property} for the home's id in the system and {<field key>} for a field. No
   * placeholder may be in the host name.
   */
  address: string;
  fields: BookingSystemField[];
  /** The home's id in the system: how a business finds it, and its kind. */
  /**
   * The home's id in the system: how a business finds it, and its kind. In the address as {property}, or, with `param`,
   * sent as that query parameter (a booking page shared by all of a business's homes).
   */
  property: { label: string; hint: string; kind: ValueKind; example: string; param?: string };
  /** The query parameters the stay is sent in. check_in and check_out are YYYY-MM-DD. */
  params: { check_in: string; check_out: string; adults?: string; children?: string; guests?: string };
  /**
   * How chosen add-ons are sent: each one as `item` (with {addon}, the add-on's id in the system, and {count}),
   * joined with `join` in the query parameter `param`.
   */
  addons?: { param: string; item: string; join: string; label: string; hint: string; kind: ValueKind; example: string };
  /** What a business should know, shown with the system in the portal. */
  notes?: string[];
};

/** A business's own add-on, saved in the portal: its id in the booking system, and how a guest chooses it. */
export type BookingAddon = {
  id: string;
  name: string;
  note?: string;
  /** The homes it is offered with (ids in inventory.csv); none means every home. */
  homes?: string[];
  /** yes: on or off. number: 1 to max. dogs: as many as the dogs the guest set on the booking screen, at most max. */
  pick: "yes" | "number" | "dogs";
  max: number;
};

/** A business's setup for one booking system, saved in the portal (`integrations.bookingSite`). */
export type BookingSystemSetup = { system: string; values: Record<string, string>; properties: Record<string, string>; addons?: BookingAddon[] };

export type StayAsk = { unit: string; check_in: string; check_out: string; adults: number; children: number };

const ID = /^[a-z][a-z0-9-]{1,30}$/;
/** A file in booking-systems/: its id, then .json. */
export const ID_OF_FILE = /^[a-z][a-z0-9-]{1,30}\.json$/;
const KEY = /^[a-z][a-z_]{1,20}$/;
const PARAM = /^[A-Za-z][A-Za-z0-9_.\-[\]]{0,39}$/;
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const RESERVED = ["property", "addon", "count"];
const JOINS = [",", ";", "|", "+"];
const ITEM = /^(?:[A-Za-z0-9_.:-]|\{addon\}|\{count\})+$/;
const PLACE = /\{([a-z_]+)\}/g;
export const MAX_ADDONS = 20;
export const MAX_PROPERTIES = 200;

const isKind = (k: unknown): k is ValueKind => typeof k === "string" && Object.prototype.hasOwnProperty.call(VALUE_KINDS, k);
export const valueFits = (kind: ValueKind, v: string) => VALUE_KINDS[kind].test.test(v);
const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const https = (v: unknown) => {
  if (typeof v !== "string" || v.length > 300) return false;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};

/** Why a booking system file cannot be used, one line each; none when it can. */
export function bookingSystemProblems(s: BookingSystem): string[] {
  const out: string[] = [];
  const bad = (m: string) => out.push(`${typeof s?.id === "string" ? s.id : "?"}: ${m}`);
  if (!s || typeof s !== "object") return ["?: not an object"];
  if (typeof s.id !== "string" || !ID.test(s.id)) bad("id: lower-case letters, digits and hyphens, 2 to 31, starting with a letter");
  if (!text(s.name, 40)) bad("name: 1 to 40 characters");
  if (s.version !== undefined && (typeof s.version !== "string" || !VERSION.test(s.version))) bad('version: like "1.0.0"');
  if (!text(s.description, 300)) bad("description: 1 to 300 characters");
  if (!text(s.author, 60)) bad("author: 1 to 60 characters");
  if (s.authorUrl !== undefined && !https(s.authorUrl)) bad("authorUrl: an https address");
  if (s.github !== undefined && (typeof s.github !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(s.github))) bad("github: a GitHub user name");
  if (!https(s.site)) bad("site: the system's own https address");
  const fields = Array.isArray(s.fields) ? s.fields : [];
  if (!Array.isArray(s.fields) || fields.length > 6) bad("fields: a list of at most 6");
  const keys = new Set<string>();
  for (const f of fields) {
    const k = typeof f?.key === "string" ? f.key : "?";
    if (!KEY.test(k) || RESERVED.includes(k)) bad(`fields.${k}: key is lower case and underscores, and not ${RESERVED.join(", ")}`);
    if (keys.has(k)) bad(`fields.${k}: used twice`);
    keys.add(k);
    if (!text(f?.label, 40)) bad(`fields.${k}.label: 1 to 40 characters`);
    if (!text(f?.hint, 200)) bad(`fields.${k}.hint: 1 to 200 characters`);
    if (!isKind(f?.kind)) bad(`fields.${k}.kind: one of ${Object.keys(VALUE_KINDS).join(", ")}`);
    else if (typeof f.example !== "string" || !valueFits(f.kind, f.example)) bad(`fields.${k}.example: must be ${VALUE_KINDS[f.kind].says}`);
    if (f?.param !== undefined && (typeof f.param !== "string" || !PARAM.test(f.param))) bad(`fields.${k}.param: a query parameter name`);
    if (f?.optional !== undefined && typeof f.optional !== "boolean") bad(`fields.${k}.optional: true or false`);
  }
  if (!https(s.address)) bad("address: an https address");
  else {
    const used = [...s.address.matchAll(PLACE)].map((m) => m[1]);
    for (const u of used) if (u !== "property" && !keys.has(u)) bad(`address: {${u}} is neither {property} nor a field`);
    const byParam = typeof s.property?.param === "string";
    if (!byParam && !used.includes("property")) bad("address: needs {property}, the home's id in the system, or property.param");
    if (byParam && used.includes("property")) bad("address: {property} is sent as property.param, so it is not in the address too");
    // The host is fixed, or it is one field of kind host, whole: never part of a name, and never anything else.
    const host = s.address.slice("https://".length).split("/")[0];
    const whole = host.match(/^\{([a-z_]+)\}$/);
    if (whole) {
      const hf = fields.find((f) => f?.key === whole[1]);
      if (!hf || hf.kind !== "host" || hf.param) bad("address: a placeholder may be the host only when it is a field of kind host");
    } else if (/[{}]/.test(host)) bad("address: no placeholder in the host name, unless one field of kind host is the whole host");
    for (const f of fields) if (f?.kind === "host" && !(whole && whole[1] === f.key)) bad(`fields.${f.key}: a field of kind host is the whole host of the address, and only that`);
    if (s.address.includes("?") || s.address.includes("#")) bad("address: no ? or #; the query is made from params and fields");
    for (const f of fields) if (f && !f.param && !used.includes(f.key)) bad(`fields.${f.key}: neither in the address nor a param`);
    for (const f of fields) if (f && !f.param && f.optional) bad(`fields.${f.key}: a field in the address cannot be optional`);
  }
  if (!s.property || !text(s.property.label, 40) || !text(s.property.hint, 200) || !isKind(s.property.kind) || s.property.kind === "host" || typeof s.property.example !== "string" || !valueFits(s.property.kind, s.property.example)) bad("property: label, hint, kind (not host) and an example of that kind");
  if (s.property?.param !== undefined && (typeof s.property.param !== "string" || !PARAM.test(s.property.param))) bad("property.param: a query parameter name");
  const p = s.params ?? ({} as BookingSystem["params"]);
  for (const k of ["check_in", "check_out"] as const) if (typeof p[k] !== "string" || !PARAM.test(p[k])) bad(`params.${k}: a query parameter name`);
  for (const k of ["adults", "children", "guests"] as const) if (p[k] !== undefined && (typeof p[k] !== "string" || !PARAM.test(p[k]!))) bad(`params.${k}: a query parameter name`);
  const names = [...Object.values(p), ...fields.map((f) => f?.param), s.addons?.param, s.property?.param].filter((x): x is string => typeof x === "string");
  if (new Set(names).size !== names.length) bad("params: a query parameter is used twice");
  if (s.addons !== undefined) {
    const a = s.addons;
    if (typeof a.param !== "string" || !PARAM.test(a.param)) bad("addons.param: a query parameter name");
    if (typeof a.item !== "string" || a.item.length > 40 || !ITEM.test(a.item) || !a.item.includes("{addon}")) bad("addons.item: {addon}, optionally {count}, and letters, digits, - _ . :");
    if (!JOINS.includes(a.join)) bad(`addons.join: one of ${JOINS.join(" ")}`);
    if (!text(a.label, 40) || !text(a.hint, 300)) bad("addons: label (40) and hint (300)");
    if (!isKind(a.kind) || typeof a.example !== "string" || !valueFits(a.kind, a.example)) bad("addons: kind and an example of that kind");
  }
  if (s.notes !== undefined && (!Array.isArray(s.notes) || s.notes.length > 5 || s.notes.some((n) => !text(n, 300)))) bad("notes: at most 5, each up to 300 characters");
  const known = new Set(["id", "name", "version", "description", "author", "authorUrl", "github", "site", "address", "fields", "property", "params", "addons", "notes"]);
  for (const k of Object.keys(s)) if (!known.has(k)) bad(`${k}: not part of the format`);
  return out;
}

/** Problems with a list: each file's, and an id used twice. */
export function bookingSystemListProblems(list: BookingSystem[]): string[] {
  const out = list.flatMap(bookingSystemProblems);
  const seen = new Set<string>();
  for (const s of list) {
    if (seen.has(s.id)) out.push(`${s.id}: used twice`);
    seen.add(s.id);
  }
  return out;
}

export const systemVersion = (s: BookingSystem) => s.version ?? "1.0.0";

/** Why a business's setup cannot be saved for this system, or null. `homes` are the ids in its inventory.csv, if known. */
export function setupProblem(s: BookingSystem, setup: BookingSystemSetup): string | null {
  for (const f of s.fields) {
    const v = (setup.values[f.key] ?? "").trim();
    if (!v) {
      if (!f.optional) return `Enter ${f.label}.`;
      continue;
    }
    if (!valueFits(f.kind, v)) return `${f.label}: ${VALUE_KINDS[f.kind].says}.`;
  }
  for (const k of Object.keys(setup.values)) if (!s.fields.some((f) => f.key === k)) return `${k} is not one of ${s.name}'s fields.`;
  const props = Object.entries(setup.properties);
  if (!props.length) return `Add each home's ${s.property.label}: one line per home, its id in inventory.csv = its ${s.property.label}.`;
  if (props.length > MAX_PROPERTIES) return `At most ${MAX_PROPERTIES} homes.`;
  for (const [home, id] of props) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(home)) return `"${home}" is not a home id from inventory.csv.`;
    if (!valueFits(s.property.kind, id)) return `${home}: the ${s.property.label} is ${VALUE_KINDS[s.property.kind].says}.`;
  }
  const addons = setup.addons ?? [];
  if (addons.length && !s.addons) return `${s.name} takes no add-ons in its links.`;
  if (addons.length > MAX_ADDONS) return `At most ${MAX_ADDONS} add-ons.`;
  const ids = new Set<string>();
  for (const a of addons) {
    if (!s.addons || !valueFits(s.addons.kind, a.id)) return `Add-on "${a.id}": the ${s.addons?.label ?? "id"} is ${s.addons ? VALUE_KINDS[s.addons.kind].says : "not taken"}.`;
    if (ids.has(a.id)) return `Add-on ${a.id} is listed twice.`;
    ids.add(a.id);
    if (!text(a.name, 60)) return `Add-on ${a.id}: give it a name of up to 60 characters.`;
    if (a.note !== undefined && (typeof a.note !== "string" || a.note.length > 200)) return `Add-on ${a.id}: keep its note under 200 characters.`;
    if (!["yes", "number", "dogs"].includes(a.pick)) return `Add-on ${a.id}: chosen by yes, number or dogs.`;
    if (!Number.isInteger(a.max) || a.max < 1 || a.max > 20) return `Add-on ${a.id}: at most 1 to 20.`;
    for (const h of a.homes ?? []) if (!setup.properties[h]) return `Add-on ${a.id}: ${h} is not one of the homes listed above.`;
  }
  return null;
}

/** The add-ons offered with one home. */
export const addonsFor = (setup: BookingSystemSetup | undefined, home: string): BookingAddon[] => (setup?.addons ?? []).filter((a) => !a.homes?.length || a.homes.includes(home));

/** An add-on as the link carries it, with {count} left for the card to fill. */
export const addonPart = (s: BookingSystem, addonId: string) => (s.addons ? s.addons.item.split("{addon}").join(addonId) : "");

/**
 * The booking page for one home and stay, with the chosen add-ons (by id, how many), or "" when it cannot be made: a
 * home without its id in the system has no link.
 */
export function systemLink(s: BookingSystem, setup: BookingSystemSetup, ask: StayAsk, chosen: { id: string; count: number }[] = []): string {
  const property = setup.properties[ask.unit];
  if (!property || !valueFits(s.property.kind, property)) return "";
  let missing = false;
  const path = s.address.replace(PLACE, (_all, key: string) => {
    const v = key === "property" ? property : (setup.values[key] ?? "").trim();
    if (!v) missing = true;
    return encodeURIComponent(v);
  });
  if (missing) return "";
  try {
    const u = new URL(path);
    if (u.protocol !== "https:") return "";
    // A host from a business's value is that value exactly: a value of kind host has no character that could change it.
    const hostKey = s.address.slice("https://".length).split("/")[0].match(/^\{([a-z_]+)\}$/)?.[1];
    if (hostKey) {
      const v = (setup.values[hostKey] ?? "").trim();
      if (!valueFits("host", v) || u.hostname !== v) return "";
    }
    if (s.property.param) u.searchParams.set(s.property.param, property);
    for (const f of s.fields) {
      const v = (setup.values[f.key] ?? "").trim();
      if (f.param && v) u.searchParams.set(f.param, v);
    }
    u.searchParams.set(s.params.check_in, ask.check_in);
    u.searchParams.set(s.params.check_out, ask.check_out);
    if (s.params.adults) u.searchParams.set(s.params.adults, String(ask.adults));
    if (s.params.children) u.searchParams.set(s.params.children, String(ask.children));
    if (s.params.guests) u.searchParams.set(s.params.guests, String(ask.adults + ask.children));
    const offered = addonsFor(setup, ask.unit);
    const items = chosen
      .map((c) => ({ a: offered.find((x) => x.id === c.id), n: Math.floor(c.count) }))
      .filter((c): c is { a: BookingAddon; n: number } => Boolean(c.a) && c.n > 0)
      .map((c) => addonPart(s, c.a.id).split("{count}").join(String(Math.min(c.n, c.a.max))));
    if (s.addons && items.length) u.searchParams.set(s.addons.param, items.join(s.addons.join));
    return u.toString();
  } catch {
    return "";
  }
}

/** The built-in booking systems. Others come from `booking-systems/` of the public repository. */
export const BOOKING_SYSTEMS: BookingSystem[] = [
  {
    id: "lodgify",
    name: "Lodgify",
    version: "1.0.0",
    description: "Lodgify's checkout: the guest lands on the home's booking page with the dates, the party and any add-ons already chosen, then books and pays there.",
    author: "BizPlug",
    authorUrl: "https://www.bizplug.ai",
    site: "https://www.lodgify.com",
    address: "https://checkout.lodgify.com/{account}/{property}/addons",
    fields: [
      { key: "account", label: "Account name", hint: "In your Lodgify booking links, the part right after checkout.lodgify.com/.", kind: "slug", example: "your-account" },
      { key: "currency", label: "Currency", hint: "The currency your booking page shows prices in, such as USD or EUR.", kind: "currency", example: "USD", param: "currency", optional: true },
    ],
    property: { label: "Property number", hint: "In the home's booking link, the number right after your account name.", kind: "digits", example: "123456" },
    params: { check_in: "arrival", check_out: "departure", adults: "adults", children: "children" },
    addons: {
      param: "addons",
      item: "{addon}-{count}",
      join: ",",
      label: "Add-on number",
      hint: "Open a home's booking page, add the add-on, and read the number before the dash after addons= in the address.",
      kind: "digits",
      example: "12345",
    },
    notes: ["An add-on Lodgify charges once, or per night but not per piece (a pet fee, a gate pass), is added once whatever the number: set its most to 1, and the guest adds a second dog or car on the booking page."],
  },
  {
    id: "ownerrez",
    name: "OwnerRez",
    version: "1.0.0",
    description: "OwnerRez's Booking/Inquiry widget page: the guest lands on the home's widget with the dates and party already filled in, then enters their details and books and pays on OwnerRez.",
    author: "BizPlug",
    authorUrl: "https://www.bizplug.ai",
    site: "https://www.ownerrez.com",
    address: "https://app.ownerrez.com/widgets/{widget}",
    fields: [{ key: "widget", label: "Widget key", hint: "In OwnerRez, open your Booking/Inquiry widget's code: the 32 letters and digits after app.ownerrez.com/widgets/.", kind: "slug", example: "0a1b2c3d4e5f60718293a4b5c6d7e8f9" }],
    property: { label: "Property ID", hint: "In OwnerRez, the property's ID, such as ORP12345 (Properties, then the property).", kind: "code", example: "ORP12345", param: "or_propertyId" },
    params: { check_in: "or_arrival", check_out: "or_departure", adults: "or_adults", children: "or_children" },
    notes: [
      "The widget must be one that covers the homes you list here; with a home it does not cover, OwnerRez opens another home.",
      "The guest gives their name and email on the widget before OwnerRez opens its booking and payment page.",
      "Add-ons, optional fees and pets are chosen on OwnerRez's pages; they cannot be put in the link.",
    ],
  },
  {
    id: "guesty",
    name: "Guesty",
    version: "1.0.0",
    description: "Guesty Booking Engine: the guest lands on the home's page on your Guesty booking site with the dates and number of guests filled in, then presses Book now and pays there.",
    author: "BizPlug",
    authorUrl: "https://www.bizplug.ai",
    site: "https://www.guesty.com",
    address: "https://{site}/en/properties/{property}",
    fields: [{ key: "site", label: "Booking site address", hint: "Your Guesty booking site's address without https:// and in lower case, such as your-rentals.guestybookings.com or book.example.com.", kind: "host", example: "your-rentals.guestybookings.com" }],
    property: { label: "Listing ID", hint: "Open the home on your Guesty booking site: the 24 letters and digits after /properties/ in the address.", kind: "code", example: "64b1f0c2a9e3d4001a2b3c4d" },
    params: { check_in: "checkIn", check_out: "checkOut", guests: "minOccupancy" },
    notes: [
      "Guesty takes the number of guests, adults and children together.",
      "The link opens the home's page with the dates filled in, and the guest presses Book now there. If the stay is too short or the home is taken, the page says so.",
      "Add-ons cannot be put in a Guesty link; any extras are offered on Guesty's own checkout.",
    ],
  },
  {
    id: "hostaway",
    name: "Hostaway",
    version: "1.0.0",
    description: "Hostaway's booking website: the guest lands on the home's checkout with the dates and number of guests already chosen, then books and pays there.",
    author: "BizPlug",
    authorUrl: "https://www.bizplug.ai",
    site: "https://www.hostaway.com",
    address: "https://{site}/checkout/{property}",
    fields: [{ key: "site", label: "Booking website address", hint: "Your Hostaway booking website's address without https:// and in lower case, such as your-rentals.holidayfuture.com, or your own domain.", kind: "host", example: "your-rentals.holidayfuture.com" }],
    property: { label: "Listing ID", hint: "In Hostaway, the listing's ID; on your booking website, the number after /listings/ in the home's address.", kind: "digits", example: "123456" },
    params: { check_in: "start", check_out: "end", guests: "numberOfGuests" },
    notes: [
      "Hostaway takes one number of guests, adults and children together; children's ages are asked on the checkout page.",
      "Extras (Hostaway's custom fees) cannot be put in the link: the guest adds them on the checkout page.",
      "If the dates are not open, the checkout asks the guest to pick dates again.",
    ],
  },
  {
    id: "eviivo",
    name: "eviivo",
    version: "1.0.0",
    description: "eviivo's booking page: the guest lands on the property's page with the dates and party filled in, sees the rooms free for those dates, then chooses a room and any extras and pays there.",
    author: "BizPlug",
    authorUrl: "https://www.bizplug.ai",
    site: "https://eviivo.com",
    address: "https://via.eviivo.com/{property}",
    fields: [],
    property: { label: "Property reference", hint: "In your eviivo booking link, the part after via.eviivo.com/ (and after the language, such as en-US/), such as ExampleInn12345. Rooms of one property all have its reference.", kind: "code", example: "ExampleInn12345" },
    params: { check_in: "startdate", check_out: "enddate", adults: "adults1", children: "children1" },
    notes: [
      "eviivo's link opens the whole property, not one room: the guest sees every room free for the dates and picks one there. Give every room or suite the same property reference.",
      "Extras are chosen on eviivo's payment page; they cannot be put in the link.",
      "The link books one room, for the party set in the card.",
    ],
  },
  {
    id: "wp-booking-system",
    name: "WP Booking System (WordPress)",
    version: "1.0.0",
    description: "WP Booking System on your own WordPress website: the guest lands on the home's page on your site with the dates selected and the number of guests set, then reserves and pays there.",
    author: "BizPlug",
    authorUrl: "https://www.bizplug.ai",
    site: "https://www.wpbookingsystem.com",
    address: "https://{site}/{section}/{property}/",
    fields: [
      { key: "site", label: "Website address", hint: "Your website's address without https:// and in lower case, such as www.example.com.", kind: "host", example: "www.example.com" },
      { key: "section", label: "Folder of your home pages", hint: "In the address of a home's page, the part between your website and the home's name, such as listing in www.example.com/listing/beach-house/.", kind: "slug", example: "listing" },
    ],
    property: { label: "Page name", hint: "In the address of the home's page, its last part, such as beach-house in www.example.com/listing/beach-house/.", kind: "slug", example: "beach-house" },
    params: { check_in: "wpbs-selection-start", check_out: "wpbs-selection-end", guests: "guests" },
    notes: [
      "The dates are WP Booking System's own (as its search widget links them); the number of guests is read where your site's booking form has a guests field.",
      "If your home pages are not in a folder (www.example.com/beach-house/), use My own address instead, with an address per home.",
      "Extras are chosen on your booking form; they cannot be put in the link.",
    ],
  },
];
