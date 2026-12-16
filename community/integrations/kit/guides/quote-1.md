# Build a `quote/1` adapter: services, estimates and job requests

This guide takes you from nothing to a [`quote/1`](../contracts/quote-1.md) adapter for a system a business prices jobs in: a field-service or quoting system for cleaning, plumbing, HVAC, landscaping, moving or catering. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`quote/1` is a **DRAFT**. BizPlug's quote plug-ins call it from plug-in version 0.101.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)), and it may still change until it is published.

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
- [The kit for `quote/1` at a glance](#the-kit-for-quote1-at-a-glance)

## What you are building

A customer asks a business's plug-in what a job would cost, describes the job and sends it. BizPlug calls your adapter for each part, your adapter asks the business's system, and it answers in the form the contract fixes. An estimate is never a final price: the business always prices and confirms.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The business's system

    Note over B,S: A customer asks what the business does
    B->>A: GET /v1/location and GET /v1/services
    A->>S: the account, its price list
    A-->>B: who the business is, the area it serves, each service and how it is priced

    Note over B,S: The customer describes a job
    B->>A: POST /v1/estimate with the lines, answers, a postal code, preferred dates
    Note over A: priced from the catalog: the system is not asked for a total
    A-->>B: estimate or needs_visit with a signed offer, or unavailable with a reason for each line

    Note over B,S: The customer sends it
    B->>A: POST /v1/request with the offer, the same job, the customer and the address
    Note over A: its own signature? this connection? the same job? the first time?
    A->>S: the price list again, then a new request (a lead)
    A-->>B: requested, with a request id that carries the system's id
    B->>A: GET /v1/request/{id}, DELETE /v1/request/{id}
```

A read call carries only ids, quantities, answers to the business's own questions, a postal code, a country and preferred dates. The customer's name, email and phone, the street address and the job in the customer's words arrive only with `POST /v1/request`.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `quote/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Location (required) | Say who the business is, its currency and its time zone | Ask for what is missing when the business connects, as [Jobber](../../home-services/jobber/) does for the currency and the time zone. |
| The service area | List the postal codes the business serves | Leave `service_area` out, and BizPlug does not filter. Or take the codes from a connect field, as [ServiceM8](../../home-services/servicem8/) does. |
| Services (required) | List the services with a price for each | There is no adapter to build. A service without an exact price is `on_request`. |
| Starting prices, units, add-ons | Say how each price is meant | Every priced service is `fixed`, or the business follows naming conventions your adapter reads ([step 5](#step-5-what-your-system-cannot-do)). |
| Estimate (required) | Nothing: the kit works the estimate out from the catalog | Answer `unknown` when you cannot say. Never round an amount. |
| Request (required) | Take a new request, lead or job that the business reviews, and read it back | There is no adapter to build: `POST /v1/request` and `GET /v1/request/{id}` are required calls. |
| Withdrawing (optional) | Withdraw a request the business has not taken on | Leave the function out ([step 5](#step-5-what-your-system-cannot-do)). |

A request is placed one way only, `host_confirms`: a job is never paid in the chat.

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract quote/1 --name "Acme Jobs"     # makes home-services/acme
cd home-services/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `home-services/` unless you say `--industry` with another industry. The command copies the kit's [`quote/1` starter](../starters/quote-1/) under that name. It installs nothing and fetches nothing.

```
Acme Jobs adapter on http://127.0.0.1:60394 (quote/1 DRAFT), with a stand-in for Acme Jobs. Nothing here calls the real one.

  ok    connect without BizPlug's signature: refused (401)
  ok    connect: "Acme Jobs: Bright Windows (5 services)"
  ok    status: 5 services
  ok    location: Bright Windows, USD, America/Chicago, serves 78701, 787*
  ok    services: Window cleaning (per_unit); Gutter cleaning (from); Deep clean, 3 bedrooms (fixed); Roof moss removal (on_request); Old service (fixed)
  ok    estimate: from 262.00 USD plus tax, signed, never binding
  ok    estimate needing a visit: Roof moss removal is priced on request.
  ok    outside the service area: outside_service_area
  ok    request host_confirms: a new lead in Acme Jobs, for the business to price and confirm
  ok    the same estimate sent again: the same request: one estimate, one lead
  ok    request state: requested
  ok    withdraw: withdrawn while still new
  ok    disconnect: the token opens nothing afterwards

Everything BizPlug needs answered.
```

That was the whole adapter on a port of your machine, with BizPlug's part played against it and every request signed the way BizPlug signs. You start from an adapter that passes, and every change from here is checked by tests that already pass.

| | |
| --- | --- |
| `src/system.ts`, `test/helpers.ts`, `src/app.ts` | The three files you make yours, in this order. |
| `src/config.ts` | The adapter's id, what its connection tokens start with, and the API's address. |
| `src/server.ts`, `scripts/demo.ts` | The server and the demo, a few lines each. |
| `test/adapter.test.ts` | The promises, as tests. |
| `listing/acme.json` | A draft of the listing file that will describe your adapter to BizPlug. |
| `README.md` | A template: what a business enters, what is kept where, how the system's states map, what was never verified. |

## Step 2: the system's API (`src/system.ts`)

This is the one file that is all about the system. Each method is one question the adapter asks. Rewrite the inside of each for your API, write next to it which page of the documentation it comes from, and keep what it answers: then `src/app.ts` hardly changes.

| Method | Answers | For |
| --- | --- | --- |
| `company()` | The business: id, name, currency, time zone, the postal codes it serves, a phone | connect, status, location, every price |
| `services()` | Every service: a price or none, a unit, whether it is per unit or a starting price, a quantity range, add-ons | connect, status, services, estimate, request |
| `createLead(lead)` | A new lead: the job request the business reviews, prices and confirms | request |
| `lead(id)` | Where a lead stands, and the business's own quote total when it has one | state, withdraw |
| `withdraw(id)` | A lead withdrawn; a 409 once the business has taken it on | withdraw |

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked; nothing of an answer is logged. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its oddities too (a description with HTML in it, a price that is missing).

- `on` lets one test answer any call itself: an error, a slow answer, another form.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included, and `connect()`, which answers a connection token.
- `currency` makes an account in another currency, `keys` says which API keys the stand-in knows, and `services` and `leads` are what it holds, for a test to change or read.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createQuoteApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the business gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue`, `priceable`, `validZone` |
| `GET /v1/status` | `ok`, a `label`, the number of `services`, `billing.state`. Ask the system, so that a key which stopped working shows as a 401. | `cap`, `plain` |
| `GET /v1/location` | `id`, `name`, `currency`, `timezone`, `methods`; `service_area`, `visits`, address, phone and website when known. | `plain`, `cap` |
| `GET /v1/services` | At most 100 categories and 500 services; ids of letters, digits, `.`, `_`, `:` and `-`; amounts in minor units; plain text; `prices_include_tax`. | `SERVICE_ID`, `toMinor`, `plain`, the type `QuoteService` |
| `POST /v1/estimate` | `estimate` or `needs_visit` with a signed offer for exactly this job, `unavailable` with `problems`, or `unknown`. | `readEstimate`, `priceEstimate`, `estimateBody`, `needsVisitBody`, `quoteOffers(kit)`: `draft`, `sign` |
| `POST /v1/request` | Only an offer you signed, for this connection and this job, by `host_confirms`. One offer makes one request. 409 when a service stopped being offered. | `readQuoteMethod`, `offers.read`, `offers.same`, `offers.expired`, `readJobRequest`, `readCustomer`, `placeOnce`, `kit.refs.mint` |
| `GET /v1/request/{id}` | The state, in the contract's words; the business's own quote total when it has one. | `kit.refs.open`, `unknownJob`, `isoSeconds`, `toMinor` |
| `DELETE /v1/request/{id}` | A request withdrawn, also when it already was; 409 once the business quoted, scheduled or accepted it. | `kit.refs.open` |

The starter reads the company and its services at most once a minute for each connection, in the process's memory, and reads them fresh at `POST /v1/request`.

### A service becomes a catalog entry (`serviceOf`)

This is where your system's price list becomes the contract's four price models. A service is left out when its id does not fit `SERVICE_ID` or when it has no name.

| Model | When the starter answers it | An estimate line is |
| --- | --- | --- |
| `fixed` | A price, and nothing else said | The amount times the quantity (1 unless asked otherwise) |
| `from` | The system marks the price as a starting price | The same, marked `from: true`: the total is then a lower bound |
| `per_unit` | The system marks the price as per unit | The amount times the quantity, with `unit` as the business wrote it |
| `on_request` | No price, a price of zero, or one `toMinor` cannot read exactly | Not priced: the job needs a visit |

- Every amount goes through `toMinor`, which answers `null` rather than round. A `null` makes the service `on_request` with `amount: null`. `min_quantity` and `max_quantity` bound the quantity an estimate may ask for.
- An add-on is an extra for that service: a `fixed` add-on costs its amount once per line, a `per_unit` one its amount times the quantity. The starter's add-ons are all `fixed`, and one without an exact price is left out.
- `visit_required: true` means the job is always priced after a visit, whatever its listed price. `available: false` is a service not offered now.
- `questions` are passed on only as the business set them. The starter's system has none, so it sends none. Never invent one.

### The service area (`inServiceArea`)

`location` answers `service_area: { postal_codes }` when the system gave any: each a code, or its beginning ending in `*` (`787*`). The same list is the third argument of `priceEstimate`, which checks it with `inServiceArea`. With no list nothing is checked. With a list and no postal code in the estimate the answer is `unavailable` with the reason `postal_code_required`, and for a postal code outside the list `outside_service_area`.

The contract also allows a radius around a centre and a list of countries. A radius needs the customer's postal code geocoded, which the contract leaves to the adapter or the business; the kit checks postal codes only.

### The estimate, or "needs a visit" (`priceEstimate`)

`readEstimate(body, kit.now())` gives the job as the contract defines it, add-ons and dates sorted, or throws a 400 that names the field. `priceEstimate(services, est, area)` then works out the answer from the catalog, so an adapter whose system has a price list and no estimate call writes no price arithmetic. It answers one of three:

- `unavailable`, with every problem listed: `unknown_service`, `unknown_add_on`, `unavailable`, `quantity_out_of_range`, `missing_answer` (a question marked `required` has no answer) and the two reasons of the service area. Answer it as it is, unsigned.
- `needs_visit`, when any line's service is `on_request` or `visit_required`, with a `reason` and the `services` that caused it.
- `estimate`, with the `lines`, the `subtotal`, the `basis` (`from` when any line is a starting price, else `fixed`) and whether any line is taxable.

`offers.draft(conn, est, { validMs })` writes the part of an offer the contract fixes: who signs it, for which listing, from when until when (ten minutes in the starter, fifteen at most), for which job, and a new offer id. `estimateBody(priced, currency, { taxIncluded, visits })` adds the lines and the price with `binding: false`, `needsVisitBody(priced, { visits })` the reason with no lines and no price, and `offers.sign` signs either. A request can be made from both kinds. Nothing is written anywhere: what `POST /v1/request` needs again is in the offer.

**Tax.** The starter's `services` answers `prices_include_tax: false`, because its prices are before tax; say `true`, and `taxIncluded: true`, where the system's prices are what the customer pays. An estimate says whether tax is included or added later, never an amount. With `taxIncluded: false` and a taxable line, `estimateBody` writes `taxes_extra: true`: tax is added on the business's final quote. `total` is the subtotal; `charges` and `discounts` are empty lists. Where the adapter cannot say at all, answer `{ state: "unknown", reason }` with no offer.

### One estimate, one request (`placeOnce`)

BizPlug may repeat `POST /v1/request`, and two instances may get it at the same moment. `placeOnce` makes one request whatever happens:

```ts
const { offer, key } = offers.read(conn, body.offer);     // throws unless it is your own offer, for this connection
const est = readEstimate(body, kit.now());
if (!offers.same(offer, est)) throw bad("The job is not the one estimated.");
const extras = readJobRequest(body, est, { requireAddress: true, visits: true, now: kit.now() });
const customer = readCustomer(body);
const answer = await placeOnce(kit.store, {
  key, method, expired: offers.expired(offer), name: cfg.name,
  work: async () => { /* read the prices again, make the lead, answer { state: "requested", id } */ },
});
```

- `readJobRequest` gives what only this call carries: the `description` (the job in the customer's words, at most 2,000 characters), the `address` (its postal code must be the one estimated) and `bookVisit`, a wished time for an assessment visit. `requireAddress` refuses a request without an address, and `visits: false` refuses a `book_visit`.
- A repeat answers what the first call answered, also after the offer expired. Inside `work`, the starter reads the services again and runs `priceEstimate` again. A service that is gone, or a subtotal that is no longer the signed total, throws `new AdapterError("unavailable", ...)`: nothing is sent, the call answers 409 and the customer asks for a new estimate.
- Throw `unavailable` or a 400 (`bad`) only when the system certainly made nothing. The offer may then be tried again at once. Any other error means nobody knows what the system did, and the offer stays claimed for two minutes.

What the business receives is yours to write. The starter sends the lines, the answers, the preferred dates, the customer, the address, the description, a wished visit time, the estimate in words (`estimate_note`) and a `reference` made from the offer, so the same estimate always sends the same reference. A `book_visit` is answered as `visit: { state: "requested", start }`: the business still confirms the time.

### The request id, its state and withdrawing it

`kit.refs.mint(conn, "request", [lead.id])` makes the id BizPlug is given: the system's own id, with a tag only your adapter can make for this connection. `kit.refs.open` reads it back, or answers null for anyone else's id, and `unknownJob()` is the 404 for that.

Write the system's states in the contract's words in one place (`STATES` in the starter): `requested`, `reviewing`, `scheduled`, `quoted`, `accepted`, `completed`, `declined`, `cancelled`. Answer only the states your system can tell apart, and say in your README how they map. `requestState` also answers `updated_at` when the system gives a time, and `quote: { total, currency }` when the business's own quote has a total that `toMinor` reads exactly.

`withdraw` answers `{ "state": "cancelled" }` for a request that is still new, and again for one already withdrawn. Once the business has taken it on, it throws `unavailable` (409), also when the system itself answers 409: the customer must contact the business.

## Step 5: what your system cannot do

The starter offers every part of the contract: a service area, all four price models, add-ons, visit requests and withdrawing. Take out what your system cannot do, in the code and in your README together:

| It cannot | Do this |
| --- | --- |
| Withdraw a request | Leave `withdraw` out of `createQuoteApp`: the call is optional. |
| Take a wished visit time | Answer `visits: false` in the location, and pass `visits: false` to `estimateBody`, `needsVisitBody` and `readJobRequest`. |
| Say which area the business serves | Leave `service_area` out and give `priceEstimate` no area. Or add a connect field for the postal codes. |
| Tell a starting price or a unit price from a fixed one | Answer `fixed`, or read conventions the business can follow: a description starting "From", a name ending "per window", an item named "Add-on: ...", as the two reference adapters do. |
| State a price exactly | The service is `on_request`, and the estimate answers `needs_visit`. |
| Tell every state apart | Map the ones it has in `STATES`, and document the mapping. |
| Estimate at all | `estimate` answers `{ state: "unknown", reason }`. The services still work. |

Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/quote-1.openapi.json): the status, the location, the services, the signed offer (its signature against your key set, its lifetime, its domain, that it is never binding, that its lines and total add up), and with `--write` the request, that repeating it makes no second one, its state and its withdrawal.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract quote/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`), and `api_key` is the one connect field: the runner connects with it as a business would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 25 checks passed, 1 to look at.` The one to look at is the offer's `canonical_domain`, which is `127.0.0.1` while you develop.

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract quote/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real request in the business's system, so add it only on a test account. Compare the services and an estimated total with what the system itself shows, and write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)).

What is particular to `quote/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"quote/1"` |
| `spans` | `["jobs"]` |
| `capabilities` | `["location", "services", "estimate", "request"]`. `services` and `estimate` are required, and `request` is the one that places. |
| `checkout` | `["host_confirms"]`, the only method |
| `connect.fields` | The fields your `connect` reads |

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/quote-1/](../starters/quote-1/) | The plainest complete `quote/1` adapter: an API key, a price list that says how each price is meant, a service area from the system, a lead. |
| [home-services/jobber/](../../home-services/jobber/) | A [sign-in instead of a key](../GUIDE.md#a-sign-in-instead-of-a-key): OAuth with renewed tokens kept in the store, a settings page for the currency, the time zone and the postal codes, a price list read by naming conventions, a request found again by its reference when the system's answer was lost. |
| [home-services/servicem8/](../../home-services/servicem8/) | An API key and an optional `postal_codes` connect field, whether prices include tax read from the price list itself, a job whose id is made from the signed offer so that a retry finds it, and "withdrawn here" kept in the store to tell `cancelled` from `declined`. |

Every `quote/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `quote/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createQuoteApp(kit, { connect, status, location, services, estimate, request, requestState, withdraw })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `mayForward`, `deadlines`. |
| `readEstimate(body, now)`, `readQuoteMethod(body)`, `readJobRequest(body, est, options)`, `readCustomer(body)`, `readPostalCode(v)` | What BizPlug asked, checked; a 400 that names the field otherwise. |
| `priceEstimate(catalog, est, area)`, `inServiceArea(area, postal)` | An estimate, "needs a visit" or the problems, from a catalog; the service area check. |
| `estimateBody(priced, currency, options)`, `needsVisitBody(priced, options)` | The offer's body for a priced job, and for one priced after a visit. |
| `quoteOffers(kit)`: `draft`, `sign`, `read`, `same`, `expired` | The offer's fixed part, the signed envelope, and your own offer read back at `/v1/request`. |
| `placeOnce(kit.store, { key, method, expired, work })` | One estimate, one request. |
| `kit.refs.mint`, `kit.refs.open`, `unknownJob()` | A request id that carries the system's id; the 404 for anyone else's. |
| `toMinor`, `fromMinor`, `minorDigits`, `priceable` | Money in minor units, or null. |
| `SERVICE_ID`, `PRICE_MODELS`, `JOB_STATES`, `QUOTE_METHODS`, `MAX_JOB_LINES`, `MAX_ADD_ONS`, `MAX_JOB_QUANTITY`, `MAX_ANSWERS`, `MAX_PREFERRED_DATES`, `MAX_DAYS_AHEAD_QUOTE`, `MAX_DESCRIPTION` | The contract's ids, price models, states, methods and limits. |

The contract itself is [quote-1.md](../contracts/quote-1.md), and it wins wherever this guide and it disagree.
