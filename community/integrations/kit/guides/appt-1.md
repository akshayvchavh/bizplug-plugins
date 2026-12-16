# Build an `appt/1` adapter: services, open times and appointments

This guide takes you from nothing to an [`appt/1`](../contracts/appt-1.md) adapter for a system a business schedules its time in: a scheduling tool, a practice management system, a salon system. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`appt/1` is a **DRAFT**. BizPlug's appointment plug-ins call it from plug-in version 0.100.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)), and it may still change until it is published.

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
- [The kit for `appt/1` at a glance](#the-kit-for-appt1-at-a-glance)

## What you are building

A customer asks a business's plug-in what can be booked and when, picks a time and makes an appointment. BizPlug calls your adapter for each part, your adapter asks the business's system, and it answers in the form the contract fixes.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The business's system

    Note over B,S: A customer asks what can be booked, and when
    B->>A: GET /v1/location and GET /v1/services (GET /v1/staff with capability staff)
    A->>S: the business, its services
    A-->>B: who the business is, its time zone, each service with its length and price or none
    B->>A: GET /v1/availability?service=..&from=..&to=..
    A->>S: the open times of that service for those local days
    A-->>B: open times only, each as a UTC instant with its local date and time

    Note over B,S: The customer picks a time
    B->>A: POST /v1/quote with the service and the start
    A->>S: is that time still open?
    A-->>B: available with a signed offer, or unavailable with a reason and the nearest open times

    Note over B,S: The customer confirms
    B->>A: POST /v1/appointment with the offer, the same service and start, and the customer
    Note over A: its own signature? this connection? the same time? the first time?
    A->>S: make the appointment
    A-->>B: confirmed, requested, or a link to the business's own booking page
    B->>A: GET /v1/appointment/{id}, DELETE /v1/appointment/{id}, POST /v1/appointment/{id}/reschedule
```

A read call carries a service id, dates, a time, a duration, a staff id and a time zone, and nothing about the customer. The customer's name, email, phone, time zone, language and note arrive only with `POST /v1/appointment`, and not even there for `partner_link`.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `appt/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Location (required) | Say who the business is and which IANA time zone it is in | There is no adapter to build, unless the business can enter the time zone when it connects. Hours, address and currency are given when the system has them. |
| Services (required) | List what can be booked, with a length for each | There is no adapter to build. A service without an exact price is listed with `price: null`, and BizPlug never names one. |
| Availability (required) | Give the open start times of one service over a range of days | There is no adapter to build. Opening hours are for showing, never for computing open times. |
| Staff | List the people or resources a customer may choose between | Leave `staff` out ([step 5](#step-5-what-your-system-cannot-do)). |
| Appointment by `instant` | Make an appointment that is confirmed at once | Leave the method out. |
| Appointment by `host_confirms` | Make an unconfirmed appointment that holds the time, for the business to confirm or decline there | Leave the method out. |
| Appointment by `partner_link` | Nothing: the business's own booking page takes the appointment | Leave the method out. |
| State and cancelling (required) | Read one appointment, and cancel it | An appointment the business does not let customers cancel online answers `409 unavailable`. |
| Reschedule | Move an appointment to another time | Leave the capability out. |

There is no `bizplug_checkout` in `appt/1`: a paid service is booked on the business's own page (`partner_link`) or paid at the visit.

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract appt/1 --name "Acme Scheduling"     # makes appointments/acme
cd appointments/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `appointments/` unless you say `--industry dental` (or another industry). The command copies the kit's [`appt/1` starter](../starters/appt-1/) under that name. It installs nothing and fetches nothing.

```
acme on http://127.0.0.1:60427 (appt/1, DRAFT), with a stand-in for Acme Scheduling. Nothing here calls the real one.

  ok    connect without BizPlug's signature: refused (401)
  ok    connect: "Acme Scheduling: Studio Dental Gent (4 services)"; the token is 154 characters, the API key sealed inside
  ok    status: 4 services, billing free
  ok    location: Studio Dental Gent, Europe/Brussels, booked by instant, host_confirms, partner_link
  ok    services: Check-up and cleaning 45 min; Implant consultation 30 min; Whitening 60 min; Emergency visit 30 min
  ok    availability: 60 open times from 2026-12-19 to 2026-12-25, first 2026-12-21 09:00 (Europe/Brussels)
  ok    quote: a signed offer for 09:00, booked by instant
  ok    appointment: confirmed, id QTUwMWmYq4OVXCX3...
  ok    the same offer again: the same appointment: one offer, one appointment
  ok    state: confirmed, 2026-12-21 09:00
  ok    reschedule: moved to 2026-12-22 09:00
  ok    cancel: cancelled in Acme Scheduling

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

This is the one file that is all about the system. Each method is one question the adapter asks. Rewrite the inside of each for your API, write next to it which page of the documentation it comes from, and keep what it answers: then `src/app.ts` hardly changes.

| Method | Answers | For |
| --- | --- | --- |
| `business()` | The business: id, name, time zone, currency, usual hours | connect, status, location, every price |
| `services()` | Every service: length, price or none, booked online or not, accepted one by one (`confirm`), booked on the business's own page (`page`) | connect, status, location, services, and every call that names a service |
| `times(serviceId, from, to)` | The open start times of a service between two instants, in milliseconds, in order | availability, quote |
| `create(input)` | A new appointment, pending or confirmed. The same `ref` again answers the appointment it made. | appointment |
| `appointment(id)`, `cancel(id)`, `move(id, start)` | Where an appointment stands; one cancelled; one at another time | state, cancel, reschedule |

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered; a refused key is `unauthorized`) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its oddities too. It has four services, one for each case: booked at once, accepted by the business, booked on the business's own page, and not booked online.

- `on` lets one test answer any call itself: an error, a slow answer, another form.
- `lose()` makes the next appointment in the system and loses its answer, and `revoke(key)` makes a key stop working.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included, and `time`, a clock a test moves by hand.
- `NOW` is a Thursday three days before the clocks go forward in Brussels, so the tests read open times across that night.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createApptApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the business gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue`, `validZone` |
| `GET /v1/status` | `ok`, a `label`, `services`, `billing.state`. Ask the system, so that a key which stopped working shows as a 401. | `cap`, `plain` |
| `GET /v1/location` | `id`, `name`, `timezone`, `methods`; `currency` when a service has a price; hours, address and `lead_minutes` when known. | `plain` |
| `GET /v1/services` | At most 200; `duration_minutes` from 5 to 720; `price` in minor units or `null`; `bookable_online`; `methods`; plain text. | `toMinor`, `plain` |
| `GET /v1/staff` | Only with capability `staff`: an `id` and the `name` the business shows, at most 100, and nothing more about a person. | |
| `GET /v1/availability` | Open times only, in order, for 1 to 14 local days; each with `start`, `end`, `date`, `local_time` and `methods`; at most 500, `more` when there are more. | `readApptAvailability`, `localDay`, `localParts`, `hhmm`, `isoSeconds` |
| `POST /v1/quote` | `available` with a signed offer for exactly this time, `unavailable` with a `reason` and at most 3 `alternatives`, or `unknown`. | `readApptRequest`, `contractOffers(kit, "appt_offer")`: `draft`, `sign` |
| `POST /v1/appointment` | Only an offer you signed, for this connection and this request, by a method the offer allows. One offer makes one appointment. 409 when the time was taken. | `offers.read`, `offers.same`, `offers.expired`, `readApptMethod`, `readApptCustomer`, `readNote`, `placeOnce`, `kit.refs.mint`, `kit.links.mint` |
| `GET /v1/appointment/{id}` | The state, in the contract's words, with the local date and time. | `kit.refs.open`, `unknownAppointment` |
| `DELETE /v1/appointment/{id}` | `cancelled`, and the same again; 409 once it has started. | `kit.refs.open` |
| `POST /v1/appointment/{id}/reschedule` | Only with capability `reschedule`: the appointment at the time of a new offer, once. | `offers.read`, `offers.same`, `placeOnce` |

The starter's `connect` refuses an account whose time zone `validZone` does not know, and one with no service booked online: the business reads the reason when it connects, not a customer in a chat.

### Services and staff (`serviceOf`)

- Every price goes through `toMinor`, which answers `null` rather than round. `null` means the system states no exact price, `0` means free, and `currency` is given only beside a number.
- A service with `bookable_online: false` is listed so the assistant can describe it. Availability answers 400 for it, and a quote answers `unavailable` with `not_bookable_online`.
- `methods` says how the service is booked (`methodsOf`), and `payment` how it is paid (`paymentOf`): `on_booking_page`, `none` for a price of 0, `at_business` for another price, absent when no price is known.
- A service that is not in the answer is not offered. An unknown service id answers `404 not_found` (`serviceAt`).
- The starter has no staff: it leaves `staff` out of `createApptApp`, answers 400 to `&staff=` in availability and `unknown_staff` in a quote. With staff, add the `staff` function, `staff_ids` on services and slots, and the capability in the listing.

### Open times and time zones (`slotsOf`, `kit/src/zone.ts`)

Every booking system stores instants, and a customer asks for "Tuesday at 9". The days BizPlug asks for are local days, read in the `timezone` of the request when it gives one, else in the business's own. On the nights the clocks change a local day is 23 or 25 hours long.

```ts
const a = readApptAvailability(url, now());          // service, from, to, and staff, duration, timezone when given
const timezone = a.timezone ?? conn.timezone;
const start = localDay(a.from, timezone).start;      // the instant that local day starts
const end = localDay(a.to, timezone).end;            // the instant the last local day ends
const times = await client(conn).times(service.id, start, end);
const p = localParts(times[0], timezone);            // p.date "2027-03-29", p.minutes 540 (09:00), p.day "mon"
// one slot: { start: isoSeconds(t), end: isoSeconds(t + minutes * 60_000), date: p.date, local_time: hhmm(p.minutes), methods }
```

- Ask the system for instants and turn each into `date` and `local_time` yourself with `localParts` and `hhmm`. Never add 24 hours to get the next day: use `localDay` and `addDays`.
- Where the system gives a local time instead of an instant, `zonedTime("2027-03-29T09:00", zone)` or `zonedToUtc(date, minutes, zone)` gives the instant. In a spring-forward gap that is the instant an hour later, and in the repeated hour of a fall-back night the first of the two.
- The contract's rule: a time that does not exist locally (02:30 on a spring-forward night) is never offered.
- `readApptAvailability` has already refused a `from` before yesterday, a range of more than 14 days, a day more than 180 days ahead and a `timezone` that is not an IANA zone.
- In the offer and in the state of an appointment, `date` and `local_time` are in the business's time zone, with `timezone` beside them.
- Availability is indicative. The quote reads the open times again (`find`): the time asked for if it is open now, and the three open times nearest to it as `alternatives`.

### The three booking methods (`methodsOf`, `book`)

`methodsOf` is the one place that says how a service is booked. In the starter a service with a `page` is `partner_link`, one the business accepts one by one (`confirm`) is `host_confirms`, and any other is `instant`. Each slot carries its methods, the offer signs them as `booking.methods`, and `readApptMethod(body, offer.booking.methods)` refuses any other.

| Method | The starter does | It answers |
| --- | --- | --- |
| `instant` | `create` in the system, which confirms it | `{ state: "confirmed", id, start, end }` |
| `host_confirms` | `create` in the system, which keeps it pending for the business | `{ state: "requested", id, start, end }` |
| `partner_link` | Makes nothing, and reads no customer: BizPlug sends none | `{ state: "redirect", url }` |

The `url` is made with `kit.links.mint(conn, page, until)`: a link through your adapter's `/go/...` to the business's own booking page, with the day of the offer added, that forwards for an hour ([the offer](../GUIDE.md#the-offer) says why it is not an open redirect). Use `partner_link` for a service paid in advance, and for one whose system requires an answer BizPlug cannot give (a question the business added to its booking form).

### One offer, one appointment (`placeOnce`)

BizPlug may repeat `POST /v1/appointment`, and two instances may get it at the same moment. `placeOnce` makes one appointment whatever happens:

```ts
const { offer, key } = offers.read(conn, body.offer);     // throws unless it is your own offer, for this connection
const r = readApptRequest(body, now());
if (!offers.same(offer, r)) throw bad("The service or time is not the one offered.");
const answer = await placeOnce(kit.store, {
  key, method, expired: offers.expired(offer), name: cfg.name,
  work: async () => { /* make the appointment in the system with ref: key, answer { state, id, start, end } */ },
});
```

- A repeat answers what the first call answered, also after the offer expired. Another method for the same offer is refused.
- Inside `work`, throw `new AdapterError("unavailable", ...)` only when the system certainly made nothing. The starter does that for a 409 from the system (`taken`): the time was taken, and the offer may be tried again at once.
- Any other error means nobody knows what the system did. The offer stays claimed for two minutes, so a retry cannot book twice.
- Mark what you make in the system. The starter sends the offer's `key` as `ref`, and the system answers the same `ref` with the appointment it already made. So a retry after a lost answer finds that appointment and makes no second one.

### Cancel and reschedule (`appointmentOf`, `cancel`, `reschedule`)

`kit.refs.mint(conn, "appt", [systemId])` makes the id BizPlug is given: the system's own id, with a tag only your adapter can make for this connection. `kit.refs.open` reads it back, and anyone else's id answers `unknownAppointment()`, a 404. An appointment the system no longer has reads as `cancelled`.

- **State.** Write the system's statuses in the contract's words in one place (`STATE` in the starter): `requested`, `confirmed`, `declined`, `cancelled`, `rescheduled`, `completed`, `no_show`. Answer only the states your system can tell apart, and say in your README how they map.
- **Cancel.** One already cancelled or declined answers `{ state: "cancelled" }` again. One that has started or passed, or that the system refuses to cancel, answers `409 unavailable`: the customer contacts the business.
- **Reschedule.** BizPlug first asks for a new offer for the same service at the new time. The starter reads it as `book` does, refuses an offer booked by `partner_link` (400) and an offer for another service (400), and moves the appointment inside `placeOnce`, so one offer moves it once. Only a pending or confirmed appointment that has not started can be moved: else `409 unavailable`, as when the new time was taken.
- The answer is `{ state, id, start, end, previous_id }`. In the starter the id stays the same. Where the system makes a new appointment, answer the new id, and let the old one answer `rescheduled` with `rescheduled_to`.

## Step 5: what your system cannot do

The starter offers all three methods and reschedule, and no staff. Take out what your system cannot do, in the code and in the listing together:

| It cannot | Do this |
| --- | --- |
| Make an appointment by API at all | Offer `partner_link` only: every service answers `["partner_link"]` in `methodsOf`, and the listing's `checkout` is `["partner_link"]`. |
| Keep an appointment unconfirmed for the business | Take `host_confirms` out of `methodsOf` and the listing's `checkout`. |
| Send a customer to a booking page of the business | Take `partner_link` out of `methodsOf` and the listing's `checkout`. |
| Move an appointment | Leave `reschedule` out of `createApptApp` and out of the listing's `capabilities`. |
| Let a customer choose a person or another length | Nothing: the starter has no `staff` function, no `staff` capability and no `durations`. |
| State a price exactly | Answer `price: null` for the service, and `price: null` in the offer. |
| Give opening hours | Leave `hours` out of the location, as the starter does when the system gives none. |
| Let a customer cancel online | `cancel` answers `409 unavailable`. |

Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/appt-1.openapi.json): the status, the location, the services, the staff when there is the capability, the open times, the signed offer (its signature against your key set, its lifetime, its domain), and with `--write` the appointment, that repeating it makes no second one, its state, moving it and cancelling it.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract appt/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`): the runner connects with it as a business would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 26 checks passed, 1 to look at, 1 skipped.` The one to look at is the offer's `canonical_domain`, which is `127.0.0.1` while you develop, and the one skipped is `GET /v1/staff`.

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract appt/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real appointment, so add it only on a test account. `--listing listing/acme.json` also checks the answers against your listing, and `--json` prints the checks for CI. Compare the services and a day's open times with what the system itself shows, on a day the clocks change too, and write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)).

What is particular to `appt/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"appt/1"` |
| `spans` | `["slots"]` |
| `capabilities` | `services`, `availability` and `quote` are required. `location` and `book` (the one that makes appointments) as the starter has them, `staff` and `reschedule` only when step 5 left them. |
| `checkout` | The methods step 5 left: `instant`, `host_confirms`, `partner_link` |
| `connect.fields` | The fields your `connect` reads |

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/appt-1/](../starters/appt-1/) | The plainest complete `appt/1` adapter: an API key, all three methods, reschedule, no staff. |
| [appointments/calcom/](../../appointments/calcom/) | An API key: open times asked for as exact local days, clock changes included, an appointment found again by a mark it carries, a paid service sent to the business's own page, reschedule. |
| [appointments/zoho-bookings/](../../appointments/zoho-bookings/) | OAuth credentials a business enters: a grant code exchanged for a refresh token, the access token kept sealed in the store, staff, open times asked day by day for each staff member. |
| [appointments/acuity/](../../appointments/acuity/) | Staff: calendars as the people a customer chooses between, `instant` and `partner_link`, reschedule with the same id. |
| [wellness/vagaro/](../../wellness/vagaro/) | A system with no call that makes an appointment: real open times, and every appointment by `partner_link` on the business's own page. |

Every `appt/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `appt/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createApptApp(kit, { connect, status, location, services, staff, availability, quote, book, appointmentState, cancel, reschedule })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `mayForward`, `deadlines`. |
| `readApptAvailability(url, now)`, `readApptRequest(body, now)`, `readApptMethod(body, allowed)`, `readApptCustomer(body)`, `readNote(note, max)` | What BizPlug asked, checked; a 400 that names the field otherwise. |
| `contractOffers(kit, "appt_offer")`: `draft`, `sign`, `read`, `same`, `expired` | The offer's fixed part, the signed envelope, and your own offer read back at `/v1/appointment`. |
| `placeOnce(kit.store, { key, method, expired, work })` | One offer, one appointment. |
| `kit.refs.mint`, `kit.refs.open`, `unknownAppointment()`, `kit.links.mint` | An appointment id that carries the system's id; the 404 for anyone else's; a link to the business's own page. |
| `localDay`, `localParts`, `localTime`, `zonedToUtc`, `zonedTime`, `addDays`, `rangeDays`, `hhmm`, `validZone` | Local days and times in a time zone, across clock changes. |
| `toMinor`, `isoSeconds`, `plain`, `cap` | Money in minor units, or null; a UTC date-time without milliseconds; plain text, cut to length. |
| `APPT_METHODS`, `APPT_STATES`, `APPT_DAYS_AHEAD`, `MAX_RANGE_DAYS`, `MIN_DURATION`, `MAX_DURATION` | The contract's words and limits. |

The contract itself is [appt-1.md](../contracts/appt-1.md), and it wins wherever this guide and it disagree.
