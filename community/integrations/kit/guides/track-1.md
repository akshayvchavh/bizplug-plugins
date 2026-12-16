# Build a `track/1` adapter: a directory, a verified look-up, and requests

This guide takes you from nothing to a [`track/1`](../contracts/track-1.md) adapter for a system that holds an organization's own records: a chamber's or an association's membership software, a property manager's work orders, a public service's cases. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`track/1` is a **DRAFT**. BizPlug's track plug-ins call it from plug-in version 0.101.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)), and it may still change until it is published.

What is the same for every contract is not repeated here: the connection token, BizPlug's signature, the store, deploying and the security checklist are in the [implementation guide](../GUIDE.md) and the [kit's README](../README.md). Every other guide is in the [list of guides](README.md).

- [What you are building](#what-you-are-building)
- [Before you start](#before-you-start)
- [Step 1: make the adapter](#step-1-make-the-adapter)
- [Step 2: the system's API](#step-2-the-systems-api-srcsystemts)
- [Step 3: the stand-in](#step-3-the-stand-in-testhelpersts)
- [Step 4: the calls](#step-4-the-calls-srcappts)
- [Step 5: what your system cannot do](#step-5-what-your-system-cannot-do)
- [Step 6: check it as BizPlug will](#step-6-check-it-as-bizplug-will)
- [Step 7: deploy and list it](#step-7-deploy-and-list-it)
- [Which adapter to read](#which-adapter-to-read)
- [The kit for `track/1` at a glance](#the-kit-for-track1-at-a-glance)

## What you are building

A person asks an organization's plug-in who its members are, whether a membership is in order, or sends it an application. BizPlug calls your adapter for each part, your adapter asks the organization's system, and it answers in the form the contract fixes. Nothing is priced or sold, so there is no quote and no signed offer: a request is a request, and the organization decides.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The organization's system

    Note over B,S: A person looks for a member
    B->>A: GET /v1/organization and GET /v1/directory (also ?q=, ?category= and ?page=)
    A->>S: the organization, its levels, its members
    A-->>B: who the organization is, and the listed members with their public fields only

    Note over B,S: A person asks about a record they already have
    B->>A: POST /v1/lookup with the reference and a second detail (the email on record)
    Note over A: too many tries for this reference or this connection?
    A->>S: the one record by its reference
    A-->>B: found with its state, or the one not-found for everything else

    Note over B,S: The person confirms a request
    B->>A: POST /v1/request with BizPlug's request id, the kind, the message and the customer
    Note over A: this request id for the first time?
    A->>S: make the request
    A-->>B: received, with an id that carries the system's id
    B->>A: GET /v1/request/{id}, DELETE /v1/request/{id}
```

BizPlug's signature is required on every call, reads included: a look-up carries a person's email and answers about their record. A person's name, email, phone and message arrive only with `POST /v1/request`. The second detail of a look-up arrives only in the body of `POST /v1/lookup`, never in a URL.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `track/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Organization (required) | Say who the organization is | There is no adapter to build. `levels` may be empty (a property manager, a utility), and `dues` is `null` where there is none or it cannot be given exactly. |
| Directory (optional) | List the members, say which agreed to be listed, and say which of their fields are public | Publish no directory ([step 5](#step-5-what-your-system-cannot-do)). A directory without an explicit opt-in is not allowed. |
| Events (optional) | List the upcoming public events | Leave it out, as the starter does. |
| Look-up (required) | Read one record by its reference, with a detail on record to compare: an email, a postal code or a last name | There is no adapter to build. |
| Request (required) | Take a request the organization reviews, and say where it stands later | There is no adapter to build. |
| Withdrawing a request | Withdraw a request that is not decided yet | Leave the function out: the kit answers `409 unavailable`. |

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract track/1 --name "Acme Members"     # makes associations/acme
cd associations/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `associations/` unless you say `--industry` with another one. The command copies the kit's [`track/1` starter](../starters/track-1/) under that name. It installs nothing and fetches nothing.

```
Acme Members adapter (track/1 DRAFT) on http://127.0.0.1:60379, with a stand-in for Acme Members.

  ok    connect: "Acme Members: Harbour Chamber of Commerce"; the API key travels sealed in the token
  ok    status: ok
  ok    organization: Harbour Chamber of Commerce; 2 levels; asks: membership_application, enquiry
  ok    directory "logistics": Acme Trading; public fields of listed members only
  ok    lookup 1001 with its email: active, Corporate, renewal due 2027-06-30
  ok    lookup with a wrong email: the same not-found as an unknown number
  ok    membership application: received; the organization reviews it
  ok    the same request id again: the same id: one request id, one application
  ok    request state: received
  ok    withdraw: withdrawn

Everything BizPlug needs answered.
```

That was the whole adapter on a port of your machine, with BizPlug's part played against it and every request signed the way BizPlug signs. You start from an adapter that passes, and every change from here is checked by tests that already pass.

| | |
| --- | --- |
| `src/system.ts`, `test/helpers.ts`, `src/app.ts` | The three files you make yours, in this order. |
| `src/config.ts` | The adapter's id, what its connection tokens start with, and the API's address. |
| `src/server.ts`, `scripts/demo.ts` | The server and the demo, a few lines each. |
| `test/adapter.test.ts` | The promises, as tests. Most of them are about `track/1`, not about your system: keep them. |
| `listing/acme.json` | A draft of the listing file that will describe your adapter to BizPlug. |
| `README.md` | A template: what an organization enters, the privacy rules, what is kept where, what was never verified. |

## Step 2: the system's API (`src/system.ts`)

This is the one file that is all about the system. Each method is one question the adapter asks. Rewrite the inside of each for your API, write next to it which page of the documentation it comes from, and keep what it answers: then `src/app.ts` hardly changes.

| Method | Answers | For |
| --- | --- | --- |
| `organization()` | The organization: name, website, time zone, currency, and its plans with dues and whether each takes applications | connect, status, organization, request |
| `members()` | Every member: its id, `listed` (it agreed to be in the directory) and `public` (only the fields it marked public) | directory |
| `membership(number)` | One membership by its number, with the email on record, its status, plan and renewal date, or null | look-up |
| `apply(input)` | A new application or enquiry, for the organization to review | request |
| `application(id)`, `withdraw(id)` | Where a request stands; a request withdrawn | state, withdrawing |

Two things matter more here than in other contracts. `members()` must not carry what a member did not mark public: in the starter the rest of a member is never in that answer. And `apply` sends `external_id`, a mark of BizPlug's request: where your system keeps an external id, a lost answer can be found by it.

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked; nothing of an answer is logged. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its oddities too (a description with HTML in it, a website that is not `https`).

- `on` lets one test answer any call itself: an error, a slow answer, another form.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included, `connect()` for a connection token, and `time`, a clock a test moves by hand.
- `request(over)` is what BizPlug sends once a person confirmed a request in the chat.
- The stand-in has three members, and two agreed to be listed. Keep one that did not: the tests check that it never shows.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createTrackApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the organization gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue` |
| `GET /v1/status` | `ok`, a `label`, `billing.state`. Ask the system, so that a key which stopped working shows as a 401. | |
| `GET /v1/organization` | `name`, `levels`, `request_kinds`, `lookup` with its `reference_label` and `verifiers`, whether there is a `directory` and `events`, and what `payments` says. | `plain`, `cap`, `publicHttps`, `toMinor` |
| `GET /v1/directory` | 20 listings a page, page 1 to 50, with `total`, `pages` and `categories`. Only `id` and `name` are required in a listing. | `readDirectoryQuery`, `DIRECTORY_PAGE`, `kit.secrets.name`, `plain`, `publicHttps` |
| `POST /v1/lookup` | `found: true` with `kind`, `reference`, `state`, and at most a `level`, a date and `updated_at`. Everything else is the one not-found. | `readLookup`, `lookupLimits`, `sameText`, `NOT_FOUND` |
| `POST /v1/request` | One request for one `request_id`, by `host_confirms`. Always `received` at first. 409 when the organization takes no requests of that kind now. | `readTrackRequest`, `requestKey`, `placeOnce`, `kit.refs.mint` |
| `GET /v1/request/{id}` | `id` and `state`, in the contract's words. Never an email address or a phone number. | `kit.refs.open` |
| `DELETE /v1/request/{id}` | `withdrawn`, the same when repeated; 409 once the organization decided. | `kit.refs.open` |
| `GET /v1/events` | At most 10 upcoming public events, soonest first. The starter has none. | |

Privacy is the main risk of this contract. Each subsection below ends with what must never be answered, and the starter's tests check most of it.

### The organization, and what people may ask for (`organization`)

- `levels` are the system's plans: an `id`, a `name`, `open_to_applications`, and `dues` as published. Dues go through `toMinor`, which answers `null` rather than round, and a `null` is passed on as it is. Dues are for information: nothing is paid through BizPlug.
- `request_kinds` are your adapter's own ids (`membership_application`, `enquiry` in the starter), and BizPlug sends one back. `needs_level: true` makes BizPlug send a level with it. The starter offers the application only while a plan takes applications (`kindsOf`). A kind whose request must name what it is about sets `needs_reference: true` with a `reference_label`.
- `lookup.reference_label` is what the organization calls the reference a person holds, and `lookup.verifiers` names the second details your look-up checks.
- `directory` and `events` say whether those two calls answer.

The starter reads the organization and the directory at most once a minute for each connection, in the process's memory. BizPlug may keep both answers for 10 minutes itself.

### The directory, and which fields may be shown (`listings`, `directory`)

- A member is listed only when it agreed to be (`listed`, an explicit opt-in you document in your README: a group, a flag, a directory setting) and it has a name.
- A field is shown only when the organization's system marks it public. Where the system lets a member restrict a field, the restriction wins. A field your adapter cannot classify is not shown.
- Every text goes through `plain`. A website is kept only when `publicHttps` accepts it, and an email only when it is an address.
- A listing's `id` is opaque: `kit.secrets.name("member", conn.id, m.id)` in the starter, never the member number.
- `readDirectoryQuery(url)` gives `q`, `category` and `page`, checked, or throws a 400. The starter searches the listings it read by the start of each word, in the name, the category and the description.

Never answer: a member who did not opt in, a home address, a birth date, a member's dues, notes or renewal date, a member's level unless the organization publishes it as a public field, or an id that is the reference a look-up takes or encodes it readably.

### The verified look-up (`lookup`)

A reference alone opens nothing. The person gives a second detail, the verifier, and the record is shown only when it matches what the system holds:

```ts
const { reference, verifier } = readLookup(body, ["email"]);
if (!(await limits.allow(conn, reference))) return json(200, NOT_FOUND);       // counted first, whatever follows
const m = await client(conn).membership(reference);
if (!m || !sameText(verifier.email, m.email)) return json(200, NOT_FOUND);
```

- **The second detail.** `readLookup(body, accepted)` takes `email`, `postal_code` or `last_name`, and throws a 400 unless one you accept is given. `sameText` compares it with the record in constant time, case and outer spaces aside. An empty value on either side never matches.
- **One not-found.** An unknown reference, a detail that does not match, a record your adapter may not show and too many tries all answer `200` with the kit's `NOT_FOUND`, byte for byte. A reference can then not be tested.
- **The rate limit.** `lookupLimits(kit.store, kit.now)` allows 5 tries of one reference on one connection and about 120 on one connection, every 15 minutes. Ask it before the system. Every try counts, found or not, so the limit itself says nothing about whether a reference exists.
- **What a found record says.** Its `kind`, `reference` and `state`, and at most a `level`, `renewal_due` or `due`, and `updated_at`. The system's words for a state are written in the contract's in one place (`MEMBERSHIP` in the starter).

Never answer: contact details, an amount owed, notes or history, another status or message for a wrong detail than for an unknown reference, or a "too many tries" that differs from not-found.

### A request made once per request id (`submit`)

There is no offer to read back. What makes a request happen once is BizPlug's own `request_id`: BizPlug may repeat `POST /v1/request`, and two instances may get it at the same moment.

```ts
const r = readTrackRequest(body, kindsOf(o));              // throws a 400 that names the field
const key = requestKey(conn, r.request_id);                // a short name for this request id on this connection
const answer = await placeOnce(kit.store, {
  key, method: r.method, expired: false, name: cfg.name,
  work: async () => { /* make the request in the system, answer { state: "received", id, kind } */ },
});
```

- A repeat answers what the first call answered. The store remembers that for 24 hours.
- Inside `work`, throw `new AdapterError("unavailable", ...)` or `bad(...)` only when the system certainly made nothing (it answered a clear no). The same request id may then be tried again at once.
- Any other error means nobody knows what the system did. The request id stays claimed for two minutes, so a retry cannot make a second request.
- The starter sends `key` to the system as `external_id`.

`readTrackRequest` checks `request_id`, `method`, `kind`, `topic`, `message`, `customer`, `level` and `reference`. Checking that a level is one that is open to applications is yours, and so is a `400` for a kind that `needs_reference` and came without one, or with one you do not know.

Never answer anything about the person's record: the answer is `received` whoever sends it, and it never shows whether the email was already known to the organization. A request never overwrites what the organization holds about a person. It adds to it.

### The request id, its state and withdrawing it (`requestState`, `withdraw`)

`kit.refs.mint(conn, "request", [systemId])` makes the id BizPlug is given: the system's own id, with a tag only your adapter can make for this connection. `kit.refs.open` reads it back, or answers null for anyone else's id, and the starter then answers `404 not_found`. So nothing about a request is kept by the adapter.

Write the system's states in the contract's words in one place (`REQUEST` in the starter): `received`, `under_review`, `approved`, `declined`, `withdrawn`, `closed`. `DELETE` answers `{ "state": "withdrawn" }`, again when it is repeated, and `409 unavailable` once the request was decided. A state never shows an email address or a phone number.

## Step 5: what your system cannot do

The starter offers a directory, a look-up by member number and email, two kinds of request, and withdrawing. Take out what your system cannot do, in the code and in the listing together:

| It cannot | Do this |
| --- | --- |
| Say which members agreed to be listed, or which fields are public | Leave `directory` out of `createTrackApp` (the kit answers `404 not_found`), answer `directory: false` in the organization, and take `directory` out of the listing's `capabilities`. |
| Withdraw a request | Leave `withdraw` out of `createTrackApp`: the kit answers `409 unavailable`. |
| Give membership levels | Answer `levels: []`, and no kind with `needs_level`. |
| Give dues exactly | Answer `dues: null` for that level. |
| Compare an email | Name another verifier in `lookup.verifiers` and in `readLookup` (`postal_code`, `last_name`). |
| Tell all six request states apart | Answer only the ones it can, and say in your README how they map. |

A system that does have upcoming public events can add an `events` function, `events: true` in the organization and `events` in the listing's `capabilities`. Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/track-1.openapi.json): that every call is refused without BizPlug's signature and that a signature is taken once, the status, the organization, the directory, a look-up of an unknown reference, and with `--write` a request, that repeating it makes no second one, its state, withdrawing it twice, and an unknown request id.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract track/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`), and `api_key` is the only connect field: the runner connects with it as an organization would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 20 checks passed, 1 skipped.` The one skipped is `GET /v1/events`, which the starter does not publish.

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract track/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real request, so add it only on a test account. `--listing listing/acme.json` also checks the answers against your listing, and `--json` prints the checks for CI. The runner cannot know your system's records, so check these yourself: a member who did not opt in is not in the directory, a field that is not public is not shown, and a look-up with a wrong detail answers exactly what an unknown reference answers. Write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)). Look-ups are limited and request ids remembered in the store, so set `STORE_URL` when more than one instance runs ([the store](../README.md#the-store)).

What is particular to `track/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"track/1"` |
| `spans` | `["records"]` |
| `capabilities` | `lookup` and `submit`, both required, and `directory` and `events` where step 5 left them |
| `checkout` | `["host_confirms"]`, the only method |
| `connect.fields` | The fields your `connect` reads |

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/track-1/](../starters/track-1/) | The plainest complete `track/1` adapter: an API key, a directory from a `listed` flag and a `public` part, a look-up by number and email, an application and an enquiry. |
| [associations/wildapricot/](../../associations/wildapricot/) | Membership software: a member group as the opt-in, each field shown only by the system's own access levels and the member's restrictions, upcoming public events, an access token got from the API key and kept sealed in the store. |
| [associations/airtable-members/](../../associations/airtable-members/) | A base its owner built: a field-mapping convention read from the schema at connect, an opt-in checkbox, a request added as a row to the organization's own table. |

Every `track/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `track/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createTrackApp(kit, { connect, status, organization, directory, events, lookup, submit, requestState, withdraw })` | The routes around your functions, BizPlug's signature required on every one. Also `connectToken`, `pages`, `disconnected`, `deadlines`. |
| `readDirectoryQuery(url)`, `readLookup(body, accepted)`, `readTrackRequest(body, kinds)` | What BizPlug asked, checked; a 400 that names the field otherwise. |
| `lookupLimits(kit.store, kit.now)`: `allow(conn, reference)` | The tries of a look-up, counted before the system is asked. |
| `sameText(given, onRecord)`, `NOT_FOUND` | The second detail compared in constant time; the one answer for everything not shown. |
| `requestKey(conn, requestId)`, `placeOnce(kit.store, { key, method, expired, work })` | One request id, one request. |
| `kit.refs.mint`, `kit.refs.open`, `kit.secrets.name` | A request id that carries the system's id; an opaque id for a listing. |
| `plain`, `cap`, `publicHttps`, `toMinor` | Text, a website and dues that are safe to pass on, or left out. |
| `TRACK_ID`, `REFERENCE`, `REQUEST_ID`, `DIRECTORY_PAGE`, `DIRECTORY_MAX_PAGE`, `VERIFIERS`, `REQUEST_STATES`, `TRACK_METHODS`, `LOOKUPS_PER_REFERENCE`, `LOOKUPS_PER_CONNECTION`, `LOOKUP_WINDOW_MS` | The contract's forms and limits. |

The contract itself is [track-1.md](../contracts/track-1.md), and it wins wherever this guide and it disagree.
