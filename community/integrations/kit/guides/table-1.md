# Build a `table/1` adapter: open times and table reservations

This guide takes you from nothing to a [`table/1`](../contracts/table-1.md) adapter for a system that takes table reservations: a restaurant's reservation system, or the booking part of its POS. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`table/1` is a **DRAFT**. A restaurant connects it as a second integration beside its `order/1` one, and BizPlug's plug-ins call it from plug-in version 0.102.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)). It may still change until it is published. There is no money in this draft: a table is requested, not sold.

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
- [The kit for `table/1` at a glance](#the-kit-for-table1-at-a-glance)

## What you are building

A customer asks a restaurant's plug-in for a table, picks a time and confirms. BizPlug calls your adapter for each part, your adapter asks the restaurant's system, and it answers in the form the contract fixes.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The restaurant's system

    Note over B,S: A customer asks for a table
    B->>A: GET /v1/location and GET /v1/availability?date=&party=
    A->>S: the restaurant, and its times on that day for that party
    A-->>B: one entry per time, in UTC and local time, open or closed with a reason

    Note over B,S: The customer picks a time
    B->>A: POST /v1/quote with the slot and the party
    A->>S: the times of that day again, as they are now
    A-->>B: available with a signed offer, or unavailable with a reason and up to 3 other times

    Note over B,S: The customer confirms
    B->>A: POST /v1/reservation with the offer, the same slot and party, and the customer
    Note over A: its own signature? this connection? the same time and party? the first time?
    A->>S: make the booking
    A-->>B: requested (or confirmed), with a reservation id that carries the system's id
    B->>A: GET /v1/reservation/{id}, DELETE /v1/reservation/{id}
```

A read call carries only a date, a time and a party size. The customer's name, email, phone and note arrive only with `POST /v1/reservation`.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `table/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Location (required) | Say who the restaurant is, its time zone and its currency | A time zone or a currency the API does not name may come from a connect field, as in [resOS](../../restaurants/resos/). Nothing is charged, but the location needs a currency. |
| Availability (required) | Give the times the restaurant takes reservations on a day, for a party | Work the times out from what the API does give: opening hours or shifts, and the day's bookings, as resOS and [Tilby](../../restaurants/tilby/) do. |
| Why a time is closed | Tell `full`, `closed`, `party_too_large` apart | Answer `full`. `too_soon` comes from the restaurant's notice, which the adapter compares itself. |
| Quote (required) | Give the same times again, as they are now | Answer `unknown`. Availability is indicative: only the quote and the restaurant's answer count. |
| Reservation by `host_confirms` | Take a provisional booking that the restaurant confirms or declines in its system | Leave the method out ([step 5](#step-5-what-your-system-cannot-do)). |
| Reservation by `instant` | Make a confirmed booking when it has room | Leave the method out. |
| State and cancelling (required) | Read one booking's status, and cancel it | There is no adapter to build. |
| Areas (optional) | List the rooms a customer may prefer | Leave `areas` out and refuse an `area` in a request, as the starter does. |

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract table/1 --name "Acme Tables"     # makes restaurants/acme
cd restaurants/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `restaurants/` unless you say `--industry` with another one. The command copies the kit's [`table/1` starter](../starters/table-1/) under that name. It installs nothing and fetches nothing.

```
acme (table/1) on http://127.0.0.1:60382, with a stand-in for Acme Tables. Nothing here calls the real one.

  ok    connect without BizPlug's signature: refused (401)
  ok    connect: "Acme Tables: Trattoria Sole"; the token is the connection itself, sealed
  ok    status: Acme Tables: Trattoria Sole
  ok    location: Trattoria Sole, Europe/Rome, host_confirms
  ok    availability: 2026-12-17, 4 people: 10 open times, first 12:00 (Europe/Rome)
  ok    quote: signed for 12:00, 75 minutes
  ok    reservation host_confirms: a pending booking in Acme Tables; the restaurant confirms it there
  ok    the same offer reserved again: the same reservation: one offer, one booking
  ok    reservation state: requested, 4 people at 2026-12-17T11:00:00Z
  ok    cancel: cancelled in Acme Tables

Everything BizPlug needs answered.
```

That was the whole adapter on a port of your machine, with BizPlug's part played against it and every request signed the way BizPlug signs. The demo asks about the first day from tomorrow that has an open time, so its date is yours. You start from an adapter that passes, and every change from here is checked by tests that already pass.

| | |
| --- | --- |
| `src/system.ts`, `test/helpers.ts`, `src/app.ts` | The three files you make yours, in this order. |
| `src/config.ts` | The adapter's id, what its connection tokens start with, and the API's address. |
| `src/server.ts`, `scripts/demo.ts` | The server and the demo, a few lines each. |
| `test/adapter.test.ts` | The promises, as tests. |
| `listing/acme.json` | A draft of the listing file that will describe your adapter to BizPlug. |
| `README.md` | A template: what a restaurant enters, what is kept where, what was never verified. |

## Step 2: the system's API (`src/system.ts`)

This is the one file that is all about the system. Each method is one question the adapter asks. Rewrite the inside of each for your API, write next to it which page of the documentation it comes from, and keep what it answers: then `src/app.ts` hardly changes.

| Method | Answers | For |
| --- | --- | --- |
| `restaurant()` | The restaurant: id, name, time zone, currency, whether it confirms `by_hand` or `instantly`, its notice in minutes when it sets one | connect, status, location, every time |
| `times(date, party)` | Every time of a local day for a party, in order: the time on the restaurant's clock, its shift, a duration, open or not, and why not | availability, quote |
| `book(input)` | A new booking, `pending` or `confirmed`; `Refused(409)` when the time is full | reservation |
| `booking(id)` | One booking: its status, date, time and party | state |
| `cancel(id)` | The booking, cancelled; `Refused(409)` once the party was seated | cancel |

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked; nothing of an answer is logged. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

Two checks are particular to this file. `restaurant()` refuses a time zone that `validZone` does not know, because every time is worked out in it. A booking's id must be 1 to 40 letters, digits, `.`, `_` or `-`, because it travels inside the reservation id.

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its mistakes too. The starter's restaurant, Trattoria Sole in Europe/Rome, serves lunch and dinner every day but Sunday, takes up to 12 covers at each time and parties of 8 at most, and has one booking in the book already.

- `on` lets one test answer any call itself: an error, a slow answer, another form.
- `confirms: "instantly"` makes a restaurant whose system confirms at once, and `keys` gives it other API keys.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included, and `connect()`, which answers a connection token.
- `clock()` is a clock a test moves by hand, for an offer that expires or a time that comes too soon.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createTableApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the restaurant gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue` |
| `GET /v1/status` | `ok`, a `label`, `billing.state`. Ask the system, so that a key which stopped working shows as a 401. | |
| `GET /v1/location` | The same answer as `order/1`'s location, with this contract's `methods`. The starter answers `fulfilment: []` and the notice as `lead_minutes`. | `cap`, `plain` |
| `GET /v1/availability` | `date`, `party`, `timezone` and one entry per time the restaurant takes reservations that day, in order: `slot` in UTC, `local_time`, `available`, and `reason` or `methods`. | `readAvailability`, `zonedTime`, `isoSeconds` |
| `POST /v1/quote` | `available` with a signed offer for exactly this time, party and area, `unavailable` with `reason` and at most 3 `alternatives`, or `unknown`. | `readTableRequest`, `localParts`, `contractOffers(kit, "table_offer")`: `draft`, `sign` |
| `POST /v1/reservation` | Only an offer you signed, for this connection, this time and this party, by a method the offer allows. One offer makes one reservation. 409 when the time filled up. | `offers.read`, `offers.same`, `offers.expired`, `readCustomer`, `readNote`, `placeOnce`, `kit.refs.mint` |
| `GET /v1/reservation/{id}` | `id`, `state`, `slot`, `party`, the state in the contract's words. | `kit.refs.open`, `zonedTime`, `isoSeconds` |
| `DELETE /v1/reservation/{id}` | `{ "state": "cancelled" }`, the same answer when repeated; 409 once the party was seated or the reservation completed. | `kit.refs.open` |

### A time becomes a slot (`slotsOf`)

`readAvailability(url, kit.now())` gives `date` and `party` as the contract defines them, or throws a 400 that names the field: a real date, not before yesterday, at most 120 days ahead, and a party of 1 to 50. The starter then turns each of the system's times into one entry:

- The system's time is local. `zonedTime(date, time, r.timezone)` gives the instant, also across a daylight-saving change, and `isoSeconds` writes it as `slot`. A time that cannot be read is left out.
- A time the system calls closed gets its `reason` when that is one of the contract's four words (`REASONS`), and `full` otherwise.
- A time the system calls open is `too_soon` when it comes before now plus the restaurant's notice (`DEFAULT_NOTICE_MINUTES`, 60, when the restaurant sets none).
- An open time carries the `methods` the restaurant takes (`methodsOf`): `instant` when its system confirms at once, `host_confirms` otherwise.
- `shift` is given only where the system names one.

A day the restaurant is closed answers an empty `slots`. The contract lets BizPlug keep this answer for 2 minutes, and calls it indicative.

### The quote (`quote`)

`readTableRequest(body, kit.now())` gives `slot`, `party` and `area`, or throws a 400 that names the field. The starter finds the local date of the slot (`localParts`), reads that day's times again, and answers one of two:

- `unavailable`, with the reason of the time asked for (`closed` when the restaurant has no such time) and the open times nearest to it as `alternatives`, at most 3. They are not signed.
- `available`, with the offer.

Answer `unknown` when your adapter cannot tell at all. The starter never does.

`offers.draft(conn, req, { keep })` writes the part of an offer the contract fixes: who signs it, for which listing, from when until when (10 minutes unless `validMs` says otherwise, never more than 15), for which request, and a new offer id. `keep` travels sealed inside the offer id: the starter keeps the local date and time the booking will be made for. You add `availability` and `reservation` (`local_time`, `timezone`, `duration_minutes`, `shift`, `methods`), and `offers.sign` signs it. Nothing is written anywhere: what `POST /v1/reservation` needs again is in the offer.

The offer signs that the adapter offered this time to this party. It is not a promise that the restaurant accepts.

### One offer, one reservation (`placeOnce`)

BizPlug may repeat `POST /v1/reservation`, and two instances may get it at the same moment. `placeOnce` makes one booking whatever happens:

```ts
const req = readTableRequest(body, kit.now());
const { offer, kept, key } = offers.read<{ date: string; time: string }>(conn, body.offer);   // throws unless it is your own offer, for this connection
if (!offers.same(offer, req)) throw bad("The time, party or area is not the one offered.");
const answer = await placeOnce(kit.store, {
  key, method, expired: offers.expired(offer), name: cfg.name,
  work: async () => { /* make the booking in the system, answer { state, id } */ },
});
```

- `method` must be one of the offer's own `reservation.methods`. The starter checks that itself, before `placeOnce`.
- A repeat answers what the first call answered, also after the offer expired. Another method for the same offer is refused.
- Inside `work`, throw `new AdapterError("unavailable", ...)` only when the system certainly made nothing (the starter does for a 409: the time filled up). The offer may then be tried again at once. A `bad(...)` gives the offer back the same way.
- Any other error means nobody knows what the system did. The offer stays claimed for two minutes, so a retry cannot book twice.

The starter sends `reference: "bizplug-<key>"` with the booking, which names the offer in the system. Where your system can look a booking up by such a reference, look first, inside `work`: a booking an earlier attempt made, its answer lost, is then found instead of made again. Tilby and resOS both do this.

### The reservation id, and what comes after

`kit.refs.mint(conn, "table", [b.id])` makes the id BizPlug is given: the system's own booking id, with a tag only your adapter can make for this connection. `kit.refs.open(conn, "table", id)` reads the parts back, or answers null for anyone else's id, and the starter then throws `new AdapterError("not_found", ...)`. A 404 from the system for a booking that is gone becomes the same `not_found`.

Write the system's states in the contract's words in one place (`STATES` in the starter): `requested`, `confirmed`, `declined`, `cancelled`, `seated`, `completed`, `no_show`. Say in your README how they map. The draft has no webhooks: the restaurant's decision is read with `GET /v1/reservation/{id}`.

## Step 5: what your system cannot do

The starter offers one method for each restaurant: `host_confirms` where the restaurant confirms by hand, `instant` where its system confirms at once. Take out what your system cannot do, in the code and in the listing together:

| It cannot | Do this |
| --- | --- |
| Confirm a booking at once | Make `methodsOf` answer `["host_confirms"]` only, and take `instant` out of the listing's `checkout`. |
| Take a provisional booking | Answer `["instant"]` only, and take `host_confirms` out of the listing's `checkout`. |
| List the times of a day | Work them out in `times()` from opening hours or shifts and the day's bookings. |
| Say why a time is closed | Leave `why` out: the time answers `full`. |
| Name its time zone or its currency | Add a connect field for it, check it in `connect` (`validZone`) and seal it in the connection token. |
| Give a duration | The starter's client answers 90 minutes when the system names none. resOS leaves `duration_minutes` out instead. |
| Offer areas | Nothing: the starter answers no `areas` and refuses a request that names an `area` with a 400. |

Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/table-1.openapi.json): the status, the location, a day's availability, the quote and its signed offer (its signature against your key set, its lifetime, that a changed offer is refused), and with `--write` the reservation, that repeating it makes no second one, its state, its cancellation twice and an unknown id.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract table/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`), and `api_key` is the starter's only connect field: the runner connects with it as a restaurant would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 23 checks passed, 1 to look at.` The one to look at is the offer's `canonical_domain`, which is `127.0.0.1` while you develop.

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract table/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real booking, so add it only on a test restaurant, never one taking real guests. `--listing listing/acme.json` also checks the answers against your listing, and `--json` prints the checks for CI. Compare a few days, a closed day and a large party with what the system's own booking page shows, and write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)).

What is particular to `table/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"table/1"` |
| `spans` | `["tables"]` |
| `capabilities` | `["location", "availability", "quote", "reserve"]`, all four |
| `checkout` | The methods step 5 left: `host_confirms`, `instant` |
| `connect.fields` | The fields your `connect` reads |

A restaurant connects a `table/1` listing as a second integration beside its `order/1` one, from plug-in version 0.102.0. So a system that takes both orders and reservations has two listings with two ids, one for each contract, as Tilby has (`tilby` and `tilby-tables`). The draft's `summary` is a placeholder: write your own before the pull request.

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/table-1/](../starters/table-1/) | The plainest complete `table/1` adapter: an API key, a system that lists its own times, both methods. |
| [restaurants/tilby/](../../restaurants/tilby/) | A POS (`tilby-tables`, in `src/tables.ts`): times worked out from booking shifts and a seat limit, `host_confirms` only, a time zone from a connect field, a booking found again by its `external_id`, `order/1` served from the same folder. |
| [restaurants/resos/](../../restaurants/resos/) | A reservation system: times worked out from opening hours, special days and bookings, areas, `host_confirms` or `instant` as the restaurant chose when connecting, a booking found again by its metadata. |

Every `table/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `table/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createTableApp(kit, { connect, status, location, availability, quote, reserve, reservationState, cancel })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `deadlines`. |
| `readAvailability(url, now)`, `readTableRequest(body, now)`, `readCustomer(body)`, `readNote(note, max)` | What BizPlug asked, checked; a 400 that names the field otherwise. |
| `contractOffers(kit, "table_offer")`: `draft`, `sign`, `read`, `same`, `expired` | The offer's fixed part, the signed envelope, and your own offer read back at `/v1/reservation`. |
| `placeOnce(kit.store, { key, method, expired, work })` | One offer, one reservation. |
| `kit.refs.mint`, `kit.refs.open` | A reservation id that carries the system's own id, and opens only for the connection it was made for. |
| `zonedTime`, `localParts`, `isoSeconds`, `validZone` | A local time in the restaurant's zone as a UTC instant and back, across daylight-saving changes. |
| `TABLE_METHODS`, `MAX_PARTY`, `MAX_DAYS_AHEAD` | The contract's methods and limits. |

The contract itself is [table-1.md](../contracts/table-1.md), and it wins wherever this guide and it disagree.
