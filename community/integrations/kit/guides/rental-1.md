# Build a `rental/1` adapter: something rented for a range of time

This guide takes you from nothing to a [`rental/1`](../contracts/rental-1.md) adapter for a system that hires things out by the hour, the day or the week: desks and meeting rooms, cars, bikes, equipment, a venue, a court. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`rental/1` is a **DRAFT**. BizPlug's plug-ins call it from plug-in version 0.101.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)), and it may still change until it is published.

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
- [The kit for `rental/1` at a glance](#the-kit-for-rental1-at-a-glance)

## What you are building

A customer asks a business's plug-in what can be rented, whether it is free from one time to another, and books it. BizPlug calls your adapter for each part, your adapter asks the business's system, and it answers in the form the contract fixes.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The business's system

    Note over B,S: A customer looks at what can be rented
    B->>A: GET /v1/locations and GET /v1/resources
    A->>S: the business, its branches, its items
    A-->>B: places with a time zone and a currency, resources with rates in minor units

    Note over B,S: The customer names a time
    B->>A: GET /v1/availability?start=...&end=... (also resource, location, quantity)
    A->>S: what is free in that range
    A-->>B: for each resource: free throughout or not, with a reason and the free windows

    Note over B,S: The customer picks one rental
    B->>A: POST /v1/quote with the resource, the range, the quantity and the extras
    A->>S: the price of exactly this rental
    A-->>B: quoteable with a signed offer, unavailable with a reason, or unknown

    Note over B,S: The customer confirms
    B->>A: POST /v1/book with the offer, the same rental and the customer
    Note over A: its own signature? this connection? the same rental? the first time?
    A->>S: a booking made earlier for this offer? otherwise make it
    A-->>B: requested (or confirmed), with a booking id that carries the system's id
    B->>A: GET /v1/book/{id}, DELETE /v1/book/{id}
```

A read call carries only ids, times and quantities. The customer's name, email, phone and note arrive only with `POST /v1/book`. Every call carries BizPlug's signature, reads included.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `rental/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Locations (required) | Say where rentals start and end, with the time zone and the currency | A system without branches answers one location. A time zone and a currency are required: without them there is no adapter to build. |
| Resources (required) | List what can be rented | There is no adapter to build. Rates are indicative: a resource with no rate per hour, day or week answers `rates: []` or `price: null`, and only the quote prices it. |
| Availability (required) | Say how many of a resource are free throughout an exact range | There is no adapter to build. The windows that are free inside the range (`free`) are optional. |
| Quote (required) | Price one rental for an exact range, or give rates a price can be worked out from exactly | Answer `unknown`. Never round or guess: the signed total binds the business. |
| Book by `host_confirms` | Take a provisional booking the business confirms or declines | Leave the method out ([step 5](#step-5-what-your-system-cannot-do)). |
| Book by `instant` | Confirm a booking at once when it is free | Leave the method out. |
| Book by `partner_link` | Nothing: the business's own booking page takes the booking | Leave the method out. |
| One offer, one booking | Mark a booking with a reference of yours and find it again by that reference | Find it another way before making one (Checkfront: by the customer's email, the item and the time it was made). |

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract rental/1 --name "Acme Rentals"     # makes rentals/acme
cd rentals/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `rentals/` unless you say `--industry` with another industry. The command copies the kit's [`rental/1` starter](../starters/rental-1/) under that name. It installs nothing and fetches nothing.

```
Acme Rentals adapter (rental/1, DRAFT) on http://127.0.0.1:60391, with a stand-in for Acme Rentals. Nothing leaves this machine.

  ok    connect without BizPlug's signature: refused (401)
  ok    connect: "Acme Rentals: Velo & Co (3 to rent)"; the token is the connection itself, sealed
  ok    status: 3 resources
  ok    locations: Amsterdam Centraal (Europe/Amsterdam), Amsterdam Zuid (Europe/Amsterdam)
  ok    resources: City bike 4.50 EUR/hour; Cargo bike 9.00 EUR/hour; Meeting room 25.00 EUR/hour
  ok    availability: 2026-12-18T08:00:00Z to 2026-12-18T16:00:00Z: 3 resources free
  ok    quote: 2026-12-19T10:00 to 2026-12-19T13:00 Europe/Amsterdam: 32.00 EUR (City bike, 3 hours + Helmet), signed until 2026-12-16T18:06:29Z
  ok    book host_confirms: requested: an option in Acme Rentals the business confirms
  ok    the same offer booked again: the same booking: one offer, one booking
  ok    booking state: requested, 2026-12-19T09:00:00Z to 2026-12-19T12:00:00Z
  ok    cancel: cancelled in Acme Rentals
  ok    book instant: the meeting room, 50.00 EUR: confirmed at once
  ok    an overlapping time: unavailable (booked)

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
| `README.md` | A template: what a business enters, what is kept where, what was never verified. |

## Step 2: the system's API (`src/system.ts`)

This is the one file that is all about the system. Each method of `RentalsClient` is one question the adapter asks. Rewrite the inside of each for your API, write next to it which page of the documentation it comes from, and keep what it answers: then `src/app.ts` hardly changes.

| Method | Answers | For |
| --- | --- | --- |
| `shop()` | The business: name, currency, time zone, whether prices include tax, the shortest notice in minutes | connect, status, every time and every price |
| `branches()` | The places a rental starts and ends, with their address | locations |
| `items()` | What is rented and the add-ons: stock, hourly and daily rate, deposit, an add-on's price | resources, the extras, quote |
| `availability({ from, to, branch, quantity, item })` | For each item: how many are free throughout, and when `quantity` are free | availability |
| `quote(ask)` | The system's own price of one rental with its lines, or a reason it cannot be had | quote |
| `book(input)`, `byReference(reference)` | A new booking; the bookings an earlier try made with the same reference | book |
| `booking(id)`, `cancel(id)` | Where a booking stands; a booking cancelled | state, cancel |

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked; nothing of an answer is logged. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its oddities too (an amount written as a decimal, a description with HTML in it).

- `on` lets one test answer any call itself: an error, a slow answer, another form.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included, `connect()` for a connection token, and `time`, a clock a test moves by hand.
- `currency` makes a shop in another currency, `keys` and `revoke` decide which API keys it knows, and `bookings` and `to(part)` show what the adapter made and which calls it sent.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createRentalApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the business gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue`, `priceable`, `validTimeZone` |
| `GET /v1/status` | `ok`, a `label`, `resources`, `billing.state`. Ask the system, so that a key which stopped working shows as a 401. | |
| `GET /v1/locations` | At most 100 places, each with `id`, `name`, `timezone` and `currency`; `methods` and `lead_minutes`; address, phone and hours when known. | `RESOURCE_ID`, `plain` |
| `GET /v1/resources` | At most 500 resources; ids of letters, digits, `.`, `_`, `:` and `-`; rates in minor units; plain text. | `RESOURCE_ID`, `toMinor`, `plain` |
| `GET /v1/availability` | One entry for each resource asked about: `available` for the whole window, a `reason` when not, `quantity_available` and `free` when the system says. | `readRentalAvailability`, `localDateTime`, `freeWindows`, `overlaps` |
| `POST /v1/quote` | `quoteable` with a signed offer for exactly this rental, `unavailable` with a `reason`, or `unknown`. | `readRentalRequest`, `rentalRequest`, `rentalOffers(kit)`: `draft`, `sign`; `billableUnits`, `cheapestRate` |
| `POST /v1/book` | Only an offer you signed, for this connection and this rental, by a method the offer allows. One offer makes one booking. 409 when it was taken since the quote. | `readRentalMethod`, `offers.read`, `offers.same`, `offers.expired`, `readCustomer`, `readNote`, `placeOnce`, `kit.refs.mint` |
| `GET /v1/book/{id}` | The state, in the contract's words, with `resource`, `start`, `end` and `updated_at` when known. | `kit.refs.open`, `unknownRental`, `isoSeconds` |
| `DELETE /v1/book/{id}` | `cancelled`, also the second time; 409 once the rental has started or ended. | `kit.refs.open` |

### Locations and their time zones (`locations`)

- One entry for each place a rental starts or ends. The starter answers every branch whose id fits `RESOURCE_ID`, with `pickup: true` and `return: true`, and the shop's one time zone and currency for all of them. `methods` is its `METHODS`, and `lead_minutes` the shop's shortest notice.
- `connect` refuses a shop whose time zone `validTimeZone` does not know or whose currency is not `priceable`: such a connection could never quote.
- BizPlug sends and reads UTC, whole minutes, and turns "Friday at 10" into UTC with the location's `timezone`. The adapter never guesses a zone from the request. Beside each UTC time it answers the local one: `localDateTime(ms, zone)` gives `2027-03-12T10:00`. A system that keeps local times needs the other direction: `zonedTime("2027-03-12T10:00", zone)` gives the instant. On the night the clocks go forward it is the instant an hour later, and in the repeated hour the first of the two.

### Resources and how each is priced (`resources`)

- An item is left out when its id does not fit `RESOURCE_ID`, when it has no name or when its stock is below 1.
- One of a kind is `kind: "resource"`. Several interchangeable ones are a `category`, with their number as `quantity`. `type` is one of the contract's nine (`desk`, `office`, `meeting_room`, `day_pass`, `vehicle`, `equipment`, `venue`, `court`, `other`). The starter answers `other` for anything else.
- `rates` holds one entry for each unit the system has a rate for: `hour`, `day` or `week`. The starter reads an hourly and a daily rate. Every price goes through `toMinor`, which answers `null` rather than round. Rates are indicative: seasonal prices, minimums and charging rules are the system's, and only the quote's price counts.
- `spans` says how it is rented: `hours`, `days` or both. The starter answers both for an item with an hourly rate, and `["days"]` otherwise.
- `deposit` is held by the business on top of the price and is never part of a total. `extras` are the add-ons, each with a `price` per `rental`, `hour` or `day` and a `max_quantity`. The starter's add-ons are all priced per rental.

### Availability over a range of time (`availability`)

`readRentalAvailability(url, kit.now())` gives `start`, `end`, `quantity` and, when asked, `resource` and `location`, or throws a 400 that names the field: a window is at most 31 days, in whole minutes, and must not have ended.

- A range is half-open: `[start, end)`. A rental that ends at 12:00 and one that starts at 12:00 do not overlap (`overlaps`).
- `available` is whether the whole window is free for `quantity`. When it is not, the starter answers a `reason`: `too_soon` before the lead time, `not_rentable` when the system does not report the item, `booked` when fewer are free than asked. `quantity_available` is how many are free throughout, when the system says.
- `free` lists the windows inside the range in which it is free, each with `local_start` and `local_end`. The starter passes on the windows the system gives. For a system that gives busy times, `freeWindows(from, to, busy, minMs)` turns them into free ones. Availability is indicative: only the quote counts.

### The signed rental quote (`quote`)

`readRentalRequest(body, kit.now())` gives the rental as the contract defines it, or throws a 400 that names the field: a resource, a range of at most 92 days that starts at most 400 days ahead and not more than 5 minutes ago, a quantity from 1 to 50, at most 20 extras each named once and sorted by id, and `location` and `return_location` when given. The starter then answers one of three:

- `unavailable`, with one reason: `unknown_resource`, `unknown_extra` (an extra that is not one of the shop's add-ons), `one_way_not_offered`, `too_soon`, or the system's own reason in the contract's words (`REASONS` in the starter: `booked`, `closed`, `too_short`, `too_long`, `extra_not_offered`).
- `unknown`, when the adapter cannot state the total exactly: a currency that cannot be priced, an amount `toMinor` will not pass on, or lines that do not add up to the system's total.
- `quoteable`, with the offer.

`offers.draft(conn, rentalRequest(r), { keep: branch.id })` writes the part of an offer the contract fixes: who signs it, for which listing, from when until when (ten minutes unless `validMs` says otherwise, never more than fifteen), for which rental, and a new offer id. What you `keep` travels sealed in that id and comes back from `offers.read` as `kept`. You add `availability`, `rental` (the resource, the locations and the range as `local_start` and `local_end` in the location's `timezone`, for the assistant to say), `lines`, `price`, `deposit` and `booking`, and `offers.sign` signs it. Nothing is written anywhere: what `POST /v1/book` needs again is in the offer.

**Units of time and extras.** A line is of `kind` `rental` or `extra` and says what was billed: `unit` (`hour`, `day`, `week`, or `rental` for a flat price), `units`, `quantity`, `unit_price` and `total`, where `total` is `unit_price × units × quantity`. A line may also be the system's own total with `unit` and `units` left out. The starter takes every line and the total from the system and never adds up a price of its own. For a system that gives only rates, `billableUnits(ms, unit)` counts every started unit (25 hours are 2 days), and `cheapestRate(rates, ms)` picks the rate with the lowest total for the range.

**Tax and deposit.** `price.total` is `subtotal + charges − discounts + taxes not included`, exact. Where the system prices before tax and does not say the tax for a quote, the starter sets `taxes_added: true`: the business adds its taxes at payment. The deposit, times the quantity, is in `deposit` with `collected: "by_business"`, outside the total.

**One-way rentals.** `return_location` names another place than `location`. The starter has none: a rental ends where it starts, and another `return_location` answers `one_way_not_offered`. An id that is not one of the locations is a 400.

### The booking methods (`METHODS`)

| Method | The starter sends | The answer |
| --- | --- | --- |
| `host_confirms` | A booking with the system's status `option`: the business confirms or declines it there and takes payment itself | `{ "state": "requested", "id" }` |
| `instant` | A booking with the status `confirmed` | `{ "state": "confirmed", "id" }` |
| `partner_link` | Not in the starter. The contract: the business's own booking page for this rental, on a host in `booking_hosts` | `{ "state": "redirect", "url" }` |

`readRentalMethod(body, METHODS)` answers a 400 for a method this adapter does not take. `readCustomer(body)` gives the name, the email and the phone when one was sent, and `readNote(body.note, 500)` the note. An adapter may answer 400 without a phone.

### One offer, one booking (`placeOnce`)

BizPlug may repeat `POST /v1/book`, and two instances may get it at the same moment. `placeOnce` makes one booking whatever happens:

```ts
const { offer, kept: branch, key } = offers.read<string>(conn, body.offer);   // throws unless it is your own offer, for this connection
const r = readRentalRequest(body, kit.now());
if (!offers.same(offer, rentalRequest(r))) throw bad("The rental is not the one quoted.");
const answer = await placeOnce(kit.store, {
  key, method, expired: offers.expired(offer), name: cfg.name,
  work: async () => { /* find a booking with the reference `bizplug-${key}`, or make it; answer { state, id } */ },
});
```

- A repeat answers what the first call answered, also after the offer expired. Another method for the same offer is refused.
- The contract also asks for a mark in the system itself: the starter gives the booking the reference `bizplug-<key>` and looks for it with `byReference` before it makes one. A booking whose answer was lost is found, not made twice.
- Inside `work`, throw `new AdapterError("unavailable", ...)` only when the system certainly made nothing (the starter: it answered 409). The offer may then be tried again at once. Any other error means nobody knows what the system did. The offer stays claimed for two minutes, so a retry cannot book twice.

### The booking id, state and cancelling

`kit.refs.mint(conn, "rental", [systemId])` makes the id BizPlug is given: the system's own id, with a tag only your adapter can make for this connection. `kit.refs.open(conn, "rental", id)` reads it back, or answers null for anyone else's id, which is a 404 (`unknownRental()`).

Write the system's statuses in the contract's words in one place (`STATES` in the starter): `requested`, `confirmed`, `declined`, `cancelled`, `in_use`, `completed`, `no_show`. Answer only the states your system can tell apart, and say in your README how they map.

`DELETE /v1/book/{id}` cancels for the customer. A booking already cancelled answers `{ "state": "cancelled" }` again, and a declined one `{ "state": "declined" }`. One that is `in_use`, `completed` or `no_show` answers `409 unavailable`: the customer must contact the business. The business's own cancellation terms apply, and the adapter does not refund.

## Step 5: what your system cannot do

The starter offers two branches in one time zone, hourly and daily rates, extras per rental, and booking by `host_confirms` and `instant`. Take out what your system cannot do, in the code and in the listing together:

| It cannot | Do this |
| --- | --- |
| Confirm a booking at once, or take a provisional one | Take `instant`, or `host_confirms`, out of `METHODS`. |
| Take a booking by API at all | Offer `partner_link` only: the booking answers `{ "state": "redirect", "url" }`, the business's own booking page. |
| Tell branches apart | Answer one location, made from the account itself. |
| Say when a booked resource is free | Leave `free` out of the availability. |
| Offer extras | Answer `extras: []`: a quote that names one answers `unknown_extra`. |
| End a rental at another place | Keep `one_way_not_offered`, as the starter. |
| State a total exactly | `quote` answers `{ state: "unknown", reason }`. The catalogue and the availability still work. |
| Find a booking by a reference of yours | Find it another way before making one, and say in your README how. |

Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/rental-1.openapi.json): the status, the locations, the resources, the availability, the signed offer (its signature against your key set, its lifetime, its domain, lines that add up), and with `--write` the booking, that repeating it makes no second one, its state and its cancellation.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract rental/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`), and `api_key` is the one connect field the starter reads: the runner connects with it as a business would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 25 checks passed, 1 to look at.` The one to look at is the offer's `canonical_domain`, which is `127.0.0.1` while you develop.

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract rental/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real booking, so add it only on a test account. `--listing listing/acme.json` also checks the answers against your listing, and `--json` prints the checks for CI. Compare the rates and a quoted total with what the system itself shows, and write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)).

What is particular to `rental/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"rental/1"` |
| `spans` | One or both of `"hours"` and `"days"` |
| `capabilities` | From `locations`, `resources`, `availability`, `quote`, `book`. `resources`, `availability` and `quote` are required, and `book` is the one that places a booking. The starter lists all five. |
| `checkout` | From `host_confirms`, `instant` and `partner_link`. The starter's draft lists `host_confirms`. |
| `connect.fields` | The fields your `connect` reads |

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/rental-1/](../starters/rental-1/) | The plainest complete `rental/1` adapter: an API key, two branches in one time zone, hourly and daily rates, extras, the system's own price, both booking methods, a booking found again by its reference. |
| [rentals/booqable/](../../rentals/booqable/) | A system that keeps local times: every time converted with the company's zone, a rental returned at another location, a price for each line from the system, `taxes_added`, an order tagged with the offer's key, the booking methods chosen for each connection. Its calls are in `src/rental.ts`. |
| [rentals/checkfront/](../../rentals/checkfront/) | A system without branches or published rates: one location made from the account, day items counted in 24-hour periods, the system's own total with its tax as a line, a booking found again by the customer's email, `host_confirms` only. |

Every `rental/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `rental/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createRentalApp(kit, { connect, status, locations, resources, availability, quote, book, bookingState, cancel })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `mayForward`, `deadlines`. |
| `readRentalAvailability(url, now)`, `readRentalRequest(body, now)`, `readRentalMethod(body, allowed)`, `readCustomer(body)`, `readNote(note, max)` | What BizPlug asked, checked; a 400 that names the field otherwise. `readRange` is the range alone. |
| `rentalOffers(kit)`: `draft`, `sign`, `read`, `same`, `expired`; `rentalRequest(r)` | The offer's fixed part, the signed envelope, and your own offer read back at `/v1/book`; the part of a read rental an offer signs. |
| `placeOnce(kit.store, { key, method, expired, work })` | One offer, one booking. |
| `kit.refs.mint`, `kit.refs.open`, `unknownRental()` | A booking id that carries the system's own; the 404 for anyone else's. |
| `overlaps`, `freeWindows`, `billableUnits`, `cheapestRate` | Half-open ranges, and how many hours, days or weeks a range is billed as. |
| `validTimeZone`, `localDateTime`, `zonedTime` | A location's time zone, an instant as its wall clock reads, and back. |
| `toMinor`, `priceable` | Money in minor units, or null. |
| `RESOURCE_ID`, `RENTAL_METHODS`, `RENTAL_SPANS`, `RATE_UNITS`, `UNIT_MS`, `MAX_RENTAL_DAYS`, `MAX_WINDOW_DAYS`, `MAX_RENTAL_AHEAD_DAYS`, `MAX_RENTAL_QUANTITY`, `MAX_RENTAL_EXTRAS` | The contract's ids, words and limits. |

The contract itself is [rental-1.md](../contracts/rental-1.md), and it wins wherever this guide and it disagree.
