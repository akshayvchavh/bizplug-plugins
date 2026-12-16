# Build an `activity/1` adapter: products for a date, tickets and bookings

This guide takes you from nothing to an [`activity/1`](../contracts/activity-1.md) adapter for a system that sells a product for a date, often at a start time, per ticket category and with limited places: a tour operator's booking system, a museum's or a theme park's ticketing. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`activity/1` is a **DRAFT**. BizPlug's plug-ins call it from plug-in version 0.101.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)), and it may still change until it is published.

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
- [The kit for `activity/1` at a glance](#the-kit-for-activity1-at-a-glance)

## What you are building

A customer asks a business's plug-in what it offers, picks a date and a start time, says how many tickets of each category and books. BizPlug calls your adapter for each part, your adapter asks the business's system, and it answers in the form the contract fixes.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The business's system

    Note over B,S: A customer looks at what is on offer
    B->>A: GET /v1/location and GET /v1/products
    A->>S: the company, its products
    A-->>B: who the business is, and products with ticket categories priced in minor units

    Note over B,S: The customer picks a date
    B->>A: GET /v1/availability?product=&from=&to= (at most 31 days)
    A->>S: the dates and start times on sale
    A-->>B: one entry per start time, in UTC and in local time, with the places left

    Note over B,S: The customer says how many tickets
    B->>A: POST /v1/quote with the product, the date, the start and the tickets per category
    A->>S: that date again: open, places left, prices now
    A-->>B: quoteable with a signed offer, or unavailable with a reason, or unknown

    Note over B,S: The customer confirms
    B->>A: POST /v1/book with the offer, the same request and the customer
    Note over A: its own signature? this connection? the same tickets? the first time?
    A->>S: make the booking
    A-->>B: confirmed with a reference, or requested, with a booking id that carries the system's id
    B->>A: GET /v1/book/{id}, DELETE /v1/book/{id}
```

A read call carries only a product id, dates, a start time, ticket categories and quantities. The customer's name, email, phone and note arrive only with `POST /v1/book`.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `activity/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Location (required) | Say who the business is, its currency and its time zone | There is no adapter to build. |
| Products (required) | List what is on sale with its ticket categories and a price for each | There is no adapter to build. A category without a fixed price is shown with `price: null` and cannot be quoted. |
| Availability (required) | Give the dates and start times on sale for one product over a range of days | There is no adapter to build. Places left may be `remaining: null` where the system sets no limit or does not say. |
| Quote (required) | Give the price of each ticket category for one date and start, as it is now | Answer `unknown`. Never round or guess an amount: the signed total binds the business. |
| Book by `instant` | Make a confirmed booking that takes the places, with no payment | Leave the method out ([step 5](#step-5-what-your-system-cannot-do)). |
| Book by `host_confirms` | Take a request or an unconfirmed booking that the business confirms | Leave the method out. |
| Book by `partner_link` | Nothing: the business's own booking page takes the booking | Leave the method out. |
| Cancel | Cancel a booking, and refuse past the cut-off | Leave `cancel` out: the customer contacts the business. |

With `instant` and `host_confirms` the business takes payment itself. `activity/1` has no method by which BizPlug charges the customer.

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract activity/1 --name "Acme Tours"     # makes tours-activities/acme
cd tours-activities/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `tours-activities/` unless you say `--industry` and another folder. The command copies the kit's [`activity/1` starter](../starters/activity-1/) under that name. It installs nothing and fetches nothing.

```
Acme Tours adapter (activity/1, DRAFT) on http://127.0.0.1:60385, with a stand-in for Acme Tours. Nothing here calls the real one.

  ok    connect without BizPlug's signature: refused (401)
  ok    connect: "Acme Tours: Amalfi Boats (2 tours)"; the token is the connection itself, sealed
  ok    status: 2 products
  ok    location: Amalfi Boats, Europe/Rome, EUR, books by host_confirms, instant
  ok    products: 2 products; Harbour boat tour: Adult 45.00 EUR, Child 22.50 EUR
  ok    availability: 2026-12-19 to 2026-12-25: first open 2026-12-19 09:30 Europe/Rome (2026-12-19T08:30:00Z), 12 places left
  ok    quote: 2 adults and a child: 122.50 EUR, signed, valid until 2026-12-16T18:06:26Z
  ok    book instant: confirmed in Acme Tours, reference ST-1001
  ok    the same quote booked again: the same booking: one quote, one booking
  ok    booking state: confirmed, 3 tickets on 2026-12-19
  ok    cancel: cancelled, refund 122.50 EUR

Everything BizPlug needs answered.
```

That was the whole adapter on a port of your machine, with BizPlug's part played against it and every request signed the way BizPlug signs. The demo asks about the week that starts three days from today, so your dates differ. The first open start here fell on a Saturday, when the stand-in's adult ticket costs 50 instead of 45: the quote took that start's own price. You start from an adapter that passes, and every change from here is checked by tests that already pass.

| | |
| --- | --- |
| `src/system.ts`, `test/helpers.ts`, `src/app.ts` | The three files you make yours, in this order. |
| `src/config.ts` | The adapter's id, what its connection tokens start with, and the API's address. |
| `src/server.ts`, `scripts/demo.ts` | The server and the demo, a few lines each. |
| `test/adapter.test.ts` | The promises, as tests. |
| `listing/acme.json` | A draft of the listing file that will describe your adapter to BizPlug. |
| `README.md` | A template: what a business enters, what is kept where, what was never verified. |

## Step 2: the system's API (`src/system.ts`)

This is the one file that is all about the system. Each method is one question the adapter asks. Rewrite the inside of each for your API, write next to it which page of the documentation it comes from, and keep what it answers: then `src/app.ts` hardly changes.

| Method | Answers | For |
| --- | --- | --- |
| `company()` | The business: id, name, currency, time zone, phone, website | connect, status, location, every price and local time |
| `tours()` | Every product: its start times (none for a whole day), whether it is confirmed at once, its largest group, its ticket types with a price each, its extras, its free cancellation hours | connect, products, quote, the booking methods |
| `departures(tourId, from, to)` | One entry per date and start time, both days included: open, sold out or closed, the seats left or null, the prices per ticket type | availability, quote |
| `book(input)` | A new booking, confirmed or pending. A refusal with 409 when the seats were taken, with 422 when the price is not the one sent | book |
| `findByRef(ref)` | The booking made with this external reference, or null | book |
| `booking(id)`, `cancel(id)` | Where a booking stands; a booking cancelled, with its refund when the system states one | state, cancel |

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked; nothing of an answer is logged. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its oddities too (a description in HTML, a price written as a decimal, a day the boat stays in, a product with no limit on places).

- `on` lets one test answer any call itself: an error, a slow answer, another form. `keys` are the API keys it knows.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included, and `connect()`, which answers a connection token.
- `clock()` is a clock a test moves by hand. `TOUR` and `TOUR_TOTAL` are one request and its exact total, for the tests that quote and book.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createActivityApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the business gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue`, `priceable`, `isTimeZone`, `publicHttps` |
| `GET /v1/status` | `ok`, a `label`, `items` (the number of products), `billing.state`. | |
| `GET /v1/location` | `id`, `name`, `currency`, `timezone`, `methods`; address, phone and website when known. | `ACTIVITY_METHODS`, `plain`, `cap`, `publicHttps` |
| `GET /v1/products` | At most 200 products; ids of letters, digits, `.`, `_`, `:` and `-`; prices in minor units; plain text. | `ACTIVITY_ID`, `toMinor`, `plain` |
| `GET /v1/availability` | One entry per start time on each day asked, in order, at most 31 days: `available`, a `reason` when not, `remaining`. | `readActivityRange`, `zonedTime`, `isoSeconds` |
| `POST /v1/quote` | `quoteable` with a signed offer for exactly these tickets on this date and start, `unavailable` with a `reason`, or `unknown`. | `readActivityRequest`, `ticketCount`, `activityOffers(kit)`: `draft`, `sign` |
| `POST /v1/book` | Only an offer you signed, for this connection and this request, by a method the offer allows. One offer makes one booking. 409 when the places were taken. | `readActivityMethod`, `offers.read`, `offers.same`, `offers.expired`, `readCustomer`, `readNote`, `placeOnce`, `kit.refs.mint` |
| `GET /v1/book/{id}` | The state, in the contract's words. | `kit.refs.open` |
| `DELETE /v1/book/{id}` | `cancelled`, with the refund when the system states one; the same when repeated; 409 past the cut-off. | `kit.refs.open`, `toMinor` |

### Products and ticket categories (`readCatalog`, `products`)

- A product is left out when its id or the id of one of its ticket categories or extras does not fit `ACTIVITY_ID`, when it has no name or when it has no ticket category. Only the first 200 are answered. A product absent from the answer is not on sale.
- `timed: true` is a product sold for a start time on a date, `timed: false` one sold for the whole date. The starter reads it from whether the system gives the tour any start times.
- A ticket category's `price` is the usual price of one ticket, a "from" price for browsing. It goes through `toMinor`, which answers `null` rather than round. `min_age` and `max_age` are passed on when the system has them.
- `max_tickets` is the most tickets one booking may have, when the system says. `extras` add their price once per booking (`per: "booking"`) or per ticket (`per: "person"`).
- `cancellation.summary` is plain text. The starter writes it, with one `refund_schedule` row, from the tour's free cancellation hours, and leaves `cancellation` out when the system says nothing.

### Availability: dates, start times, places left (`slotOf`, `availability`)

`readActivityRange(url, kit.now())` gives `product`, `from`, `to` and every date between, or throws a 400 that names the field: real dates, at most 31 days, none passed (yesterday still counts, because it may be today where the business is), at most 730 days ahead. A product the connection does not have answers 404. Availability is indicative: only the quote counts.

- **The time zone.** `date` is the business's local date. A start time is given twice: `start` in UTC and `local_time` (`HH:MM`) in the location's `timezone`, so nobody converts twice. Where the system gives wall-clock times, `zonedTime(date, time, zone)` gives the instant, also across a daylight-saving change, and `isoSeconds` writes it. It answers NaN for a time it cannot read: the starter leaves that entry out. Where the system gives instants, `localTime(ms, zone)` gives the local date and time.
- A product that is not `timed` has one entry per date, with no `start` and no `local_time`. Days with nothing on sale are left out.
- `available` is false with a `reason`: `sold_out`, `closed` or `too_soon`. The starter answers `too_soon` for a start that has passed.
- `remaining` is the places left where the system counts them, and `null` where it sets no limit or does not say. `prices` per ticket category are given only where the system has them for that start.

### The signed quote for tickets per category (`quote`)

`readActivityRequest(body, kit.now())` gives the request as the contract defines it, tickets and extras sorted by id and an empty `extras` left out, or throws a 400 that names the field: 1 to 10 ticket lines, 100 tickets at most in all, up to 20 extras. Whether `start` is one of the product's start times on that date is yours to say. The starter reads the departures of that one date again and answers one of three:

- `unavailable` with a `reason`: `unknown_product`, `unknown_category`, `unknown_extra`, `too_many_tickets` (`ticketCount(r)` against the product's largest group), `closed` when the start asked is not on sale, the entry's own reason when it is not available, `not_enough_places` (with `remaining`), `no_price`. Where it can, it adds up to 3 `alternatives`: other starts of that date with room for these tickets.
- `unknown`, when the adapter cannot state the total exactly. The reference adapters answer it when the system's own total is not the sum of the lines.
- `quoteable`, with the offer.

Each line is `unit_price × quantity`, the start's own price first and the product's otherwise. `price.total` is the sum of the lines and the extras, exact, and `price.exact` is `true`.

`offers.draft(conn, r, { keep })` writes the part of an offer the contract fixes: who signs it, for which listing, from when until when (ten minutes unless you say `validMs`, never more than fifteen), for which request, and a new offer id. `keep` travels sealed inside that id and comes back at `POST /v1/book`: the starter keeps the departure's local time and the total. You add `availability`, `activity`, `lines`, `extras`, `price`, `cancellation` and `booking`, and `offers.sign` signs it. Nothing is written anywhere.

### The booking methods (`methodsOf`)

`booking.methods` in the offer says how this quote may be booked, and the location's `methods` are all the methods the connection's products allow.

| Method | The starter offers it when | `POST /v1/book` answers |
| --- | --- | --- |
| `instant` | The system confirms the tour at once (`instant_confirmation`) | `{ "state": "confirmed", "id", "reference" }`: the places are taken, and `reference` is the system's own booking reference |
| `host_confirms` | The business confirms each booking itself | `{ "state": "requested", "id" }` |
| `partner_link` | The business gave its booking page (`booking_url`) when it connected | `{ "state": "redirect", "url" }`: nothing is booked by the adapter |

`booking.payment` is `at_business`. For `partner_link` the offer carries `booking.direct_booking_url`, a link made with `kit.links.mint` that only your adapter can make and that forwards to the business's page. `readActivityMethod(body, ACTIVITY_METHODS)` reads the method asked, and the starter refuses one the offer does not allow.

### One offer, one booking (`placeOnce`)

BizPlug may repeat `POST /v1/book`, and two instances may get it at the same moment. `placeOnce` makes one booking whatever happens:

```ts
const { offer, kept, key } = offers.read<Kept>(conn, body.offer);   // throws unless it is your own offer, for this connection
const r = readActivityRequest(body, kit.now());
if (!offers.same(offer, r)) throw bad("The product, date, start or tickets are not the ones quoted.");
const answer = await placeOnce(kit.store, {
  key, method, expired: offers.expired(offer), name: cfg.name,
  work: async () => { /* ref = `bizplug-${key}`: system.findByRef(ref), else system.book({ ..., external_ref: ref }); answer { state, id } */ },
});
```

- A repeat answers what the first call answered, also after the offer expired. Another method for the same offer is refused.
- Where the system takes an external reference, send one made from the offer and look the booking up by it before making another. A booking whose answer was lost is then found, not made twice.
- Inside `work`, throw `new AdapterError("unavailable", ...)` only when the system certainly made nothing (it answered a clear no). The offer may then be tried again at once. The starter does so for a 409 (the seats were taken) and a 422 (the price is not the one sent).
- Any other error means nobody knows what the system did. The offer stays claimed for two minutes, so a retry cannot book twice.
- The starter sends the signed total with the booking, so a system that prices it otherwise refuses it.

### State, cancelling and refunds

`kit.refs.mint(conn, "booking", [systemId])` makes the id BizPlug is given: the system's own id, with a tag only your adapter can make for this connection. `kit.refs.open` reads it back, or answers null for anyone else's id, which is a 404.

- **State.** Write the system's states in the contract's words in one place (`STATES` in the starter): `requested`, `confirmed`, `declined`, `cancelled`, `completed`, `no_show`. Answer only the states your system can tell apart, and say in your README how they map. `reference`, `product`, `date`, `start`, `tickets` (a number) and `updated_at` are given when the system has them.
- **Cancelling.** `DELETE /v1/book/{id}` answers `{ "state": "cancelled" }`, and the same when it is repeated. Past the cancellation cut-off, used or completed, it answers 409 `unavailable`, and the customer contacts the business.
- **Refunds.** `refund: { amount, currency }` is what the business's system says it will refund, in minor units. It is informational: BizPlug took no payment. The starter gives it only when the system states an amount above zero that `toMinor` can pass on exactly.

## Step 5: what your system cannot do

The starter offers timed and whole-day products with extras, by `instant` or `host_confirms` for each product, by `partner_link` when the business gave a booking page, and cancelling. Take out what your system cannot do, in the code and in the listing together:

| It cannot | Do this |
| --- | --- |
| Confirm a booking at once | Make `methodsOf` answer `host_confirms`, and take `instant` out of the listing's `checkout`. |
| Take a booking by API at all | Offer `partner_link` only: `book` answers `{ "state": "redirect", "url" }` with the offer's `booking.direct_booking_url`, and the listing's `booking_hosts` names your adapter's host. |
| Sell for a start time, or for a whole date | Answer every product with the one `timed` value, and keep only `times` or only `dates` in the listing's `spans`. |
| Count the places left, or price a start on its own | Answer `remaining: null`; leave `prices` out of the availability entries, and the quote takes the product's price. |
| State an extra's price per booking or per person | Leave `extras` out of the products. A quote that names one answers `unknown_extra`. |
| State a total exactly | `quote` answers `{ state: "unknown", reason }`. Products and availability still work. |
| Find a booking by an external reference | Take the `findByRef` look-up out of `work`. `placeOnce` still answers a repeat with what the first call answered. |
| Cancel a booking | Leave `cancel` out of `createActivityApp`. |

Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/activity-1.openapi.json): the status, the location, the products, the availability, the signed offer (its signature against your key set, its lifetime, its domain, that its lines add up to its total), and with `--write` the booking, that repeating it makes no second one, its state and cancelling it twice.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract activity/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`), and `api_key` is the one connect field it needs: the runner connects with it as a business would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 25 checks passed, 1 to look at.` The one to look at is the offer's `canonical_domain`, which is `127.0.0.1` while you develop and the host of the listing's `base_url` once deployed.

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract activity/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real booking and cancels it, so add it only on a test account. `--listing listing/acme.json` also checks the answers against your listing, and `--json` prints the checks for CI. Compare the products, a week of start times and a quoted total with what the system itself shows, and write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)).

What is particular to `activity/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"activity/1"` |
| `spans` | From `dates` (products sold for a whole date) and `times` (products sold for a start time) |
| `capabilities` | `["location", "products", "availability", "quote", "book"]`, all five |
| `checkout` | The methods step 5 left: `instant`, `host_confirms`, `partner_link` |
| `booking_hosts` | Your adapter's own host, when it offers `partner_link` |
| `connect.fields` | The fields your `connect` reads |

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/activity-1/](../starters/activity-1/) | The plainest complete `activity/1` adapter: an API key, a timed tour and a whole-day pass, extras, all three methods, a booking found again by its external reference. |
| [tours-activities/bokun/](../../tours-activities/bokun/) | A system on the OCTO API: a product for each option (`<productId>:<optionId>`), money already in minor units, local date-times with their offset, a hold and then a confirmation under one uuid made from the offer, `unknown` when the system's total is not the sum of the lines. |
| [tours-activities/rezdy/](../../tours-activities/rezdy/) | A system with decimal prices and sessions: a quote priced by the system itself and checked against the lines, the method read from each product's confirmation mode, a booking found again by a reference made from the offer, extras left out. |

Every `activity/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `activity/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createActivityApp(kit, { connect, status, location, products, availability, quote, book, bookingState, cancel })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `mayForward`, `deadlines`. |
| `readActivityRange(url, now)`, `readActivityRequest(body, now)`, `readActivityMethod(body, allowed)`, `readCustomer(body)`, `readNote(note, max)` | What BizPlug asked, checked; a 400 that names the field otherwise. |
| `activityOffers(kit)`: `draft`, `sign`, `read`, `same`, `expired` | The offer's fixed part, the signed envelope, and your own offer read back at `/v1/book`. |
| `placeOnce(kit.store, { key, method, expired, work })` | One offer, one booking. |
| `kit.refs.mint`, `kit.refs.open`, `kit.links.mint` | A booking id that carries the system's id; the link to the business's own booking page. |
| `zonedTime`, `localTime`, `isTimeZone`, `isoSeconds` | A start time in UTC and in the business's time zone, across daylight-saving changes. |
| `toMinor`, `fromMinor`, `priceable`, `ticketCount` | Money in minor units, or null; the number of tickets in a request. |
| `ACTIVITY_ID`, `ACTIVITY_METHODS`, `ACTIVITY_STATES`, `ACTIVITY_RANGE_DAYS`, `ACTIVITY_DAYS_AHEAD`, `MAX_TICKETS`, `MAX_TICKET_LINES`, `MAX_ACTIVITY_EXTRAS`, `MAX_EXTRA_QUANTITY` | The contract's limits and words. |

The contract itself is [activity-1.md](../contracts/activity-1.md), and it wins wherever this guide and it disagree.
