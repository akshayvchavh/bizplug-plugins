/**
 * What the PitchBook adapter promises BizPlug, and what it must never do, checked against the stand-in (helpers.ts).
 * Every call here is signed the way BizPlug signs it.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOT_FOUND } from "../../../kit/src/index.ts";
import { MAX_COMPANIES, RIGHTS, SHOW, shortMoney } from "../src/app.ts";
import { COMPANIES, FIELDS, KEY, fakePitchBook, makeApp, type Call } from "./helpers.ts";

const answer = (status: number) => new Response(JSON.stringify({ message: "no" }), { status });
const names = (r: { json: any }) => r.json.listings.map((l: { name: string }) => l.name); // eslint-disable-line @typescript-eslint/no-explicit-any

test("connect: IDs, websites and PitchBook links are each checked, with searches only, and the token hides the key", async () => {
  const app = makeApp();
  const r = await app.bizplug.call("POST", "/v1/connect", { body: { fields: FIELDS } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.label, "PitchBook: Riverside Startup Showcase (3 startups)");
  assert.match(r.json.connection_token, /^pbk_[A-Za-z0-9_-]+$/);
  assert.ok(!r.json.connection_token.includes(KEY));
  assert.equal(app.system.calls[0].auth, `PB-Token ${KEY}`);
  assert.ok(app.system.calls.every((c) => c.path === "/companies/search"), "connecting reads no record that costs a credit");
});

test("connect: what cannot be used is refused, and says why", async () => {
  const app = makeApp();
  const refuse = async (fields: Record<string, string>, why: RegExp) => {
    const r = await app.bizplug.call("POST", "/v1/connect", { body: { fields: { ...FIELDS, ...fields } } });
    assert.equal(r.status, 400, JSON.stringify(fields));
    assert.match(r.json.error.message, why);
  };
  await refuse({ api_key: "" }, /API key is required/);
  await refuse({ api_key: "wrong" }, /does not accept/);
  await refuse({ directory_name: "" }, /directory_name/);
  await refuse({ show: "Everything" }, /show must be/);
  await refuse({ website: "http://plain.example" }, /https/);
  await refuse({ companies: "" }, /companies is required/);
  await refuse({ companies: "Clinicflow!" }, /not a PitchBook ID/);
  await refuse({ companies: "https://pitchbook.com/news" }, /not a PitchBook ID/);
  await refuse({ companies: "nobody.example, 99999-99" }, /no company for: nobody\.example, 99999-99/);
  await refuse({ companies: "twin.example" }, /90005-55 Twin One, 90006-66 Twin Two/);
  await refuse({ companies: Array.from({ length: MAX_COMPANIES + 1 }, (_, i) => `${10000 + i}-11`).join(",") }, /At most 60/);
});

test("connect: without the right to show the data nothing is connected, and PitchBook is not asked", async () => {
  const app = makeApp();
  for (const display_rights of [RIGHTS.no, ""]) {
    const r = await app.bizplug.call("POST", "/v1/connect", { body: { fields: { ...FIELDS, display_rights } } });
    assert.equal(r.status, 400);
    assert.match(r.json.error.message, /account manager/);
  }
  assert.equal(app.system.calls.length, 0);
});

test("BizPlug's signature is required on every call, reads included", async () => {
  const app = makeApp();
  const token = await app.connect();
  assert.equal((await app.bizplug.call("GET", "/v1/directory", { token, signature: false })).status, 401);
  assert.equal((await app.bizplug.call("GET", "/v1/directory")).status, 401, "no token");
});

test("organization: a directory, and nothing that would take BizPlug's own look-ups and requests away", async () => {
  const app = makeApp();
  const token = await app.connect({ website: "https://showcase.example" });
  const r = await app.bizplug.call("GET", "/v1/organization", { token });
  assert.equal(r.json.name, "Riverside Startup Showcase");
  assert.equal(r.json.website, "https://showcase.example/");
  assert.equal(r.json.directory, true);
  assert.deepEqual(r.json.request_kinds, []);
  assert.deepEqual(r.json.lookup.verifiers, []);

  const l = await app.bizplug.call("POST", "/v1/lookup", { token, body: { reference: "90001-11", verifier: { email: "a@b.example" } } });
  assert.equal(l.text, JSON.stringify(NOT_FOUND));
  const s = await app.bizplug.call("POST", "/v1/request", { token, body: {} });
  assert.equal(s.status, 409);
  assert.equal((await app.bizplug.call("GET", "/v1/request/anything", { token })).status, 404);
});

test("directory: the startups the directory named, with sector, facts, funding and the source", async () => {
  const app = makeApp();
  const token = await app.connect();
  const r = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(names(r), ["Clinicflow", "Ledgerly", "Tidepower"]);
  const { id, ...first } = r.json.listings[0];
  assert.match(id, /^s_/);
  assert.deepEqual(first, {
    name: "Clinicflow",
    category: "Healthcare Technology Systems",
    description: "Developer of scheduling software for clinics. Founded 2023. Based in Charlotte, United States. Verticals: HealthTech, SaaS. Raised USD 4.3M in total. Last round: Seed Round, November 2026, USD 3M. Source: PitchBook.",
    website: "https://www.clinicflow.example/",
  });
  assert.match(r.json.listings[1].description, /Raised about USD 12M in total\. Last round: Early Stage VC \(Series A\), May 2026, USD 9\.5M\./);
  assert.ok(!r.json.listings[2].description.includes("Last round"), "an announced round is not money raised");
  for (const secret of ["90001-11", "99", "my.pitchbook.com", KEY]) assert.ok(!r.text.includes(secret), `${secret} is not shown`);
});

test("directory: a search never reaches a company the directory did not name", async () => {
  const app = makeApp();
  const token = await app.connect();
  assert.deepEqual(names(await app.bizplug.call("GET", "/v1/directory?q=scheduling+software", { token })), ["Clinicflow"]);
  assert.deepEqual(names(await app.bizplug.call("GET", "/v1/directory?q=Elsewhere", { token })), []);
  assert.deepEqual(names(await app.bizplug.call("GET", "/v1/directory?category=software", { token })), ["Ledgerly"]);
  assert.ok(app.system.calls.every((c) => !JSON.stringify(c).includes("Elsewhere")), "what a person types is not sent to PitchBook");
});

test("profile only: funding is neither shown nor asked for", async () => {
  const app = makeApp();
  const token = await app.connect({ show: SHOW.profile });
  const r = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.ok(!/Raised|Last round|USD/.test(r.text));
  assert.equal(app.system.to("most-recent-financing").length, 0);
});

test("credits: a record is read once a day, however often the directory is asked", async () => {
  const app = makeApp();
  const token = await app.connect();
  const paid = () => app.system.calls.filter((c) => c.path !== "/companies/search").length;
  await Promise.all([app.bizplug.call("GET", "/v1/directory", { token }), app.bizplug.call("GET", "/v1/directory?q=power", { token })]);
  assert.equal(paid(), 9, "three records for each of three startups");
  app.time.advance(23 * 3600_000);
  await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(paid(), 9);
  app.time.advance(2 * 3600_000);
  await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(paid(), 18);
});

test("rate limit: what was read is shown, the others by name; reading goes on a minute later", async () => {
  let left = 2;
  const paid = (c: Call) => c.path !== "/companies/search";
  const app = makeApp({ system: fakePitchBook({ on: (c) => (paid(c) && left-- <= 0 ? answer(429) : undefined) }) });
  const token = await app.connect();
  const r = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.total, 3);
  assert.equal(r.json.listings.filter((l: { description?: string }) => l.description).length, 2, "profiles come before sectors and rounds");
  assert.ok(r.json.listings.every((l: { website?: string }) => l.website));

  const asked = app.system.calls.length;
  await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(app.system.calls.length, asked, "PitchBook is left alone for a minute");
  app.time.advance(61_000);
  left = 100;
  const later = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.ok(later.json.listings.every((l: { description?: string; category?: string }) => l.description && l.category));
});

test("no credits left: names and websites stay, and PitchBook is not asked again for an hour", async () => {
  const app = makeApp({ system: fakePitchBook({ on: (c) => (c.path === "/companies/search" ? undefined : answer(402)) }) });
  const token = await app.connect();
  const r = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.deepEqual(names(r), ["Clinicflow", "Ledgerly", "Tidepower"]);
  assert.ok(!r.text.includes("description"));
  const asked = app.system.calls.length;
  app.time.advance(30 * 60_000);
  await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(app.system.calls.length, asked);
});

test("a contract without an endpoint: the rest is shown", async () => {
  const app = makeApp({ system: fakePitchBook({ on: (c) => (c.path.endsWith("/most-recent-financing") ? answer(403) : undefined) }) });
  const token = await app.connect();
  const r = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.match(r.json.listings[0].description, /Raised USD 4\.3M in total\. Source: PitchBook\.$/);
});

test("a key PitchBook stops accepting asks the directory to connect again, and nothing kept is shown", async () => {
  let ended = false;
  const app = makeApp({ system: fakePitchBook({ on: () => (ended ? answer(401) : undefined) }) });
  const token = await app.connect();
  await app.bizplug.call("GET", "/v1/directory", { token });
  ended = true;
  assert.equal((await app.bizplug.call("GET", "/v1/status", { token })).status, 401, "the Test button asks PitchBook");
  app.time.advance(3601_000);
  const r = await app.bizplug.call("GET", "/v1/directory", { token });
  assert.equal(r.status, 401);
  assert.equal(r.json.error.code, "unauthorized");
});

test("sixty startups: PitchBook is searched 25 at a time, and answered 20 a page", async () => {
  const many = Array.from({ length: MAX_COMPANIES }, (_, i) => ({ ...COMPANIES[0], id: `${70000 + i}-11`, name: `Startup ${String(i).padStart(2, "0")}`, website: `www.s${i}.example`, description: "Long text. ".repeat(80) }));
  const app = makeApp({ system: fakePitchBook({ companies: many }) });
  const token = await app.connect({ companies: many.map((c, i) => (i % 2 ? c.id : `s${i}.example`)).join("\n") });
  const r = await app.bizplug.call("GET", "/v1/directory?page=3", { token });
  assert.equal(r.json.total, 60);
  assert.equal(r.json.pages, 3);
  assert.equal(names(r)[19], "Startup 59");
  for (const l of r.json.listings) {
    assert.ok(l.description.length <= 500, String(l.description.length));
    assert.match(l.description, /Source: PitchBook\.$/);
  }
  assert.ok(app.system.to("/companies/search").every((c) => c.query.companyNames.split(",").length <= 25));
});

test("money is short, and says when it is an estimate", () => {
  const m = (amount: number, estimated = false) => shortMoney({ amount, currency: "EUR", estimated });
  assert.deepEqual([m(950), m(250_000), m(999_960), m(4_250_000), m(2_250_000_000), m(1_000_000, true)], ["EUR 950", "EUR 250K", "EUR 1M", "EUR 4.3M", "EUR 2.3B", "about EUR 1M"]);
});
