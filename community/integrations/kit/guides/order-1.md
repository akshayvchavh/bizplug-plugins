# Build an `order/1` adapter: a menu or a catalog, and orders

This guide takes you from nothing to an [`order/1`](../contracts/order-1.md) adapter for a system that sells from a menu or a catalog: a restaurant's POS, a shop's e-commerce platform. One command makes an adapter that already works. You then make three files yours, and check the result the way BizPlug will call it.

`order/1` is a **DRAFT**. BizPlug's order plug-ins call it from plug-in version 0.99.0 ([COMPATIBILITY.md](../COMPATIBILITY.md)), and it may still change until it is published.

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
- [The kit for `order/1` at a glance](#the-kit-for-order1-at-a-glance)

## What you are building

A customer asks a business's plug-in what is on the menu, puts a basket together and orders. BizPlug calls your adapter for each part, your adapter asks the business's system, and it answers in the form the contract fixes.

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The business's system

    Note over B,S: A customer looks at the menu
    B->>A: GET /v1/location and GET /v1/menu (also ?q= and ?category=)
    A->>S: the shop, its categories, its products
    A-->>B: who the business is, and items priced in minor units

    Note over B,S: The customer has a basket
    B->>A: POST /v1/quote with the lines and pickup or delivery
    A->>S: each product again: on sale, stock, price now
    A-->>B: quoteable with a signed offer, or unavailable with a reason for each line

    Note over B,S: The customer confirms
    B->>A: POST /v1/order with the offer, the same basket and the customer
    Note over A: its own signature? this connection? the same basket? the first time?
    A->>S: make the order
    A-->>B: requested (or held), with an order id that carries the system's id and the signed total
    B->>A: GET /v1/order/{id}, DELETE /v1/order/{id}
```

A read call carries only ids, quantities, a time and, for delivery, a postal code. The customer's name, email, phone, address and notes arrive only with `POST /v1/order`.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation. An account there is needed only from [step 6](#step-6-check-it-as-bizplug-will) on.

Check first what the system's API can do, because that decides what your adapter can offer:

| `order/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Location (required) | Say who the business is, its currency and its time zone | There is no adapter to build. Opening hours may come from a connect field instead, as in the starter. |
| Menu (required) | List what is on sale with a price for each item | There is no adapter to build. An item without an exact price (sold by weight) is shown with `price: null` and cannot be quoted. |
| A large catalog | Search products by words and by category | Answer the first 500 items and `"truncated": true`; BizPlug filters what it got. |
| Quote (required) | Give each product's price, stock and tax as they are now | Answer `unknown`. Never guess a tax or a fee: the signed total binds the business. |
| Order by `host_confirms` | Take an open, unpaid order that the business accepts | Leave the method out ([step 5](#step-5-what-your-system-cannot-do)). |
| Order by `bizplug_checkout` | Hold the stock for at least 35 minutes, record a payment later, give the hold back | Leave the method out. |
| Order by `partner_link` | Nothing: the business's own ordering page takes the order | Leave the method out. |

Today the plug-in places orders by `host_confirms` (from 0.99.0) and by `partner_link` (from 0.124.0); `bizplug_checkout` is in the contract and not yet used for orders ([COMPATIBILITY.md](../COMPATIBILITY.md)).

## Step 1: make the adapter

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract order/1 --name "Acme Shop"     # makes retail/acme
cd retail/acme
npm test
npm run demo
```

`acme` is your integration's id: 3 to 40 lower-case letters, digits and single hyphens. The adapter goes in `retail/` unless you say `--industry restaurants` (or another industry). The command copies the kit's [`order/1` starter](../starters/order-1/) under that name. It installs nothing and fetches nothing.

```
acme on http://127.0.0.1:60250 (order/1, DRAFT), with a stand-in for Acme Shop. Nothing here calls the real one.

  ok    connect without BizPlug's signature: refused (401)
  ok    connect: "Acme Shop: Linen & Thread"; the token is the connection itself, sealed
  ok    status: the key still works
  ok    location: Linen & Thread, Lisboa (Europe/Lisbon); host_confirms, bizplug_checkout
  ok    menu: 4 products; Linen blazer from 129.00 EUR in Black / M (3 left), Black / L (0 left), Navy / M
  ok    search: "tote": Canvas tote, found by the shop's own search
  ok    quote: 2 blazers (Black / M) and a gift-wrapped tote: 285.50 EUR, signed
  ok    quote beyond the stock: unavailable: 3 left
  ok    order host_confirms: requested, for the shop to accept: id TzUwMDEfMjg1NTAf...
  ok    the same quote ordered again: the same order: one quote, one order
  ok    order state: requested
  ok    cancel: withdrawn from Acme Shop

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
| `shop()` | The business: name, currency, time zone, address, whether prices include tax | connect, status, location, every price |
| `collections()` | The categories | menu |
| `products(page, { q, category })` | A page of products, and the next page or none | menu, search |
| `product(id)` | One product as it is now, or null | quote |
| `createOrder(input)` | A pending order, or a reservation for some minutes | order |
| `order(id)`, `pay(id, payment)`, `cancel(id)` | Where an order stands; a reservation paid; an order withdrawn | state, confirm, cancel |

The starter's client keeps the rules of every adapter's client: a call ends as an answer, as a clear no (`Refused`, with the status the system answered) or as "nobody knows" (`upstream_unavailable`), and the three are kept apart; every call has a time limit below BizPlug's; no redirect is followed; the form of every answer is checked; nothing of an answer is logged. They are written out in the [implementation guide, step 2](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts).

## Step 3: the stand-in (`test/helpers.ts`)

`fakeSystem()` answers `fetch` the way the system's API does. Change it together with `src/system.ts`, from the documentation: the same paths, the same forms, the same refusals, and its oddities too (a price written as text, a stock that is sometimes missing).

- `on` lets one test answer any call itself: an error, a slow answer, another form.
- `makeApp()` wires the adapter to the stand-in and gives you `bizplug`, which calls the adapter as BizPlug does, signature included.
- `includeTax: false` makes a shop that adds tax at checkout, and `products` gives it another catalog.

```bash
npm test          # after every change
npm run demo      # the same, as BizPlug would walk through it
```

## Step 4: the calls (`src/app.ts`)

One function for each call, handed to `createOrderApp`. The kit has checked BizPlug's signature, opened the connection token and read the body before your function runs.

| Call | The contract asks | The kit gives you |
| --- | --- | --- |
| `POST /v1/connect` | Check what the business gave with the system, then answer a connection token and a label. | `kit.tokens.newId`, `kit.tokens.issue`, `priceable`, `validZone` |
| `GET /v1/status` | `ok`, a `label`, `billing.state`. Ask the system, so that a key which stopped working shows as a 401. | |
| `GET /v1/location` | `id`, `name`, `currency`, `timezone`, `fulfilment`, `methods`; hours, address and `lead_minutes` when known. | `parseHours`, `hhmm`, `plain` |
| `GET /v1/menu` | At most 100 categories and 500 items; ids of letters, digits, `.`, `_`, `:` and `-`; prices in minor units; plain text; `truncated` when there is more. | `MENU_ID`, `toMinor`, `plain` |
| `POST /v1/quote` | `quoteable` with a signed offer for exactly this basket, `unavailable` with `problems`, or `unknown`. | `readBasket`, `contractOffers(kit, "order_offer")`: `draft`, `sign` |
| `POST /v1/order` | Only an offer you signed, for this connection and this basket, by a method the offer allows. One offer makes one order. 409 when something sold out. | `readMethod`, `offers.read`, `offers.same`, `offers.expired`, `readOrderExtras`, `readCustomer`, `placeOnce`, `kit.refs.mint` |
| `GET /v1/order/{id}` | The state, in the contract's words. | `kit.refs.open`, `unknownOrder` |
| `POST /v1/order/{id}/confirm` | For `bizplug_checkout`: the payment is the amount that was signed. Twice confirms once. | `kit.refs.open`, `fromMinor` |
| `DELETE /v1/order/{id}` | A hold released, or a request withdrawn; 409 once the business accepted it. | `kit.refs.open` |

### A product becomes a menu item (`itemOf`)

- An item is left out when it is not on sale, when its id does not fit `MENU_ID` or when it has no name.
- Every price goes through `toMinor`, which answers `null` rather than round. A `null` price is passed on as it is: the item can be shown and not quoted.
- A product sold only in sizes or colours answers `variant_required: true`, each variant with its own price, `stock`, `sku` and `attributes`, and the item's own price is the lowest variant's ("from").
- `stock` is given only where the system counts it. `available` is false at zero.
- `allergens` and `dietary` are passed on as the business entered them. Never infer them.

### The quote (`checkBasket`, `quote`)

`readBasket(body, kit.now())` gives the basket as the contract defines it, options sorted, or throws a 400 that names the field. The starter then reads each product of the basket again, so that the price is the one the system has now, and answers one of three:

- `unavailable`, with a problem for each line that cannot be had: `unknown_item`, `unknown_option`, `variant_required`, `sold_out`, `no_price`, `insufficient_stock` (with the `stock` left, counted over every line of that product), and for the whole basket `fulfilment_not_offered`, `too_soon` or `closed`.
- `unknown`, when the adapter cannot state the total exactly. The starter answers it for a shop that adds tax at checkout.
- `quoteable`, with the offer.

`offers.draft(conn, basket, { validMs })` writes the part of an offer the contract fixes: who signs it, for which listing, from when until when, for which basket, and a new offer id. You add `availability`, `lines`, `price`, `fulfilment` and `ordering`, and `offers.sign` signs it. Nothing is written anywhere: what `POST /v1/order` needs again is in the offer.

**Tax and fees.** `price.total` is `subtotal + charges − discounts + taxes not included`, exact. Where the system adds tax or a delivery fee itself, ask it for the total of this basket (Shopify's `draftOrderCalculate`) or work it out exactly from the system's own rates (WooCommerce). Where neither is possible, answer `unknown`.

**Time.** `fulfilment.when` is `"asap"` or a UTC date-time. The starter compares it with the business's lead time and its hours (`parseHours`, `isOpen`, in the business's time zone) and writes the time the order will be ready into the offer.

### One offer, one order (`placeOnce`)

BizPlug may repeat `POST /v1/order`, and two instances may get it at the same moment. `placeOnce` makes one order whatever happens:

```ts
const { offer, key } = offers.read(conn, body.offer);     // throws unless it is your own offer, for this connection
const basket = readBasket(body, kit.now());
if (!offers.same(offer, basket)) throw bad("The basket is not the one quoted.");
const answer = await placeOnce(kit.store, {
  key, method, expired: offers.expired(offer), name: cfg.name,
  work: async () => { /* make the order in the system, answer { state, id } */ },
});
```

- A repeat answers what the first call answered, also after the offer expired. Another method for the same offer is refused.
- Inside `work`, throw `new AdapterError("unavailable", ...)` only when the system certainly made nothing (it answered a clear no). The offer may then be tried again at once.
- Any other error means nobody knows what the system did. The offer stays claimed for two minutes, so a retry cannot order twice.

The starter also compares the total the system gives the new order with the signed total. An order the system prices otherwise is withdrawn again, and the call answers `unavailable`.

### The order id, and what comes after

`kit.refs.mint(conn, method, [systemId, total, currency])` makes the id BizPlug is given: the system's own id and the signed total, with a tag only your adapter can make for this connection and this method. `kit.refs.open` reads the parts back, or answers null for anyone else's id. So `confirm` needs no record to know what was quoted: it compares the payment with the id, and a payment that says another amount confirms nothing.

Write the system's states in the contract's words in one place (`STATES` in the starter): `requested`, `accepted`, `ready`, `completed`, `declined`, `cancelled`, `held`, `confirmed`, `released`. Answer only the states your system can tell apart, and say in your README how they map.

## Step 5: what your system cannot do

The starter offers pickup, by `host_confirms` and `bizplug_checkout`. Take out what your system cannot do, in the code and in the listing together:

| It cannot | Do this |
| --- | --- |
| Hold stock and record a payment later | Take `bizplug_checkout` out of `METHODS` and the listing's `checkout`, and leave `confirm` out of `createOrderApp`. |
| Take an order by API at all | Offer `partner_link` only: the order answers `{ "state": "redirect", "url" }`, a link made with `kit.links.mint` to the business's own ordering page. |
| Search its catalog | Ignore `q` and `category`, and answer `truncated` when there are more than 500 items. |
| Give opening hours | Keep the `pickup_hours` connect field, or leave `hours` out of the location. |
| Deliver | Keep `fulfilment: ["pickup"]`: a delivery basket answers `fulfilment_not_offered`. |
| State a total exactly | `quote` answers `{ state: "unknown", reason }`. The menu still works. |

Change the tests with it: delete the ones for what you took out, and keep every other one passing.

## Step 6: check it as BizPlug will

The conformance runner calls a running adapter the way BizPlug does, signed with the development key, and checks every answer against the contract's [OpenAPI file](../contracts/order-1.openapi.json): the status, the location, the menu, the signed offer (its signature against your key set, its lifetime, its domain), and with `--write` the order, that repeating it makes no second one, its state and its cancellation.

```bash
npm run demo -- --keep        # the demo, then it keeps serving and prints its address
node ../../kit/bin/conform.ts http://127.0.0.1:<port> --contract order/1 --dev --insecure-local --field api_key=acme-key-good --write
```

`acme-key-good` is the key the stand-in knows (`KEY` in `test/helpers.ts`): the runner connects with it as a business would, and disconnects at the end. `--dev` signs with the development key in this folder's `.dev/keys.json`, and `--insecure-local` allows an address on your own machine. Against the starter it ends `All 24 checks passed, 2 to look at.`

Then run the adapter against the real system, on your machine, with an account of your own:

```bash
npm run dev                   # the adapter on http://127.0.0.1:8787, with nothing to set
node ../../kit/bin/conform.ts http://127.0.0.1:8787 --contract order/1 --dev --insecure-local --field api_key=<a real key>
```

With `--write` that makes a real order, so add it only on a test account. `--listing listing/acme.json` also checks the answers against your listing, and `--json` prints the checks for CI. Compare the menu and a quoted total with what the system itself shows, and write in your README's **Not verified** section what you could not run.

## Step 7: deploy and list it

Deploying is the same for every adapter: `npm run keys`, three variables and `npm start` ([implementation guide, step 9](../GUIDE.md#step-9-deploy-and-list-it); [Deploy](../README.md#deploy)).

What is particular to `order/1` in `listing/<id>.json`:

| Field | Value |
| --- | --- |
| `contract` | `"order/1"` |
| `spans` | `["orders"]` |
| `capabilities` | `["location", "menu", "quote", "order"]`, all four |
| `checkout` | The methods step 5 left: `host_confirms`, `bizplug_checkout`, `partner_link` |
| `connect.fields` | The fields your `connect` reads |

Check it with `npx --yes tsx integrations/check-listing.ts <your listing file>` from the repository's root. Then two pull requests, as for every adapter: your folder first, and the listing as `community/integrations/<id>.json` once the adapter is deployed and has run against a real account.

## Which adapter to read

| Read | For |
| --- | --- |
| [starters/order-1/](../starters/order-1/) | The plainest complete `order/1` adapter: an API key, a catalog with variants and stock, both order methods. |
| [restaurants/tilby/](../../restaurants/tilby/) | A restaurant: a static token, a menu priced locally, `table/1` served from the same folder. |
| [retail/shopify/](../../retail/shopify/) | A shop: an access token kept sealed in the store, a catalog searched upstream, a quote priced by the system itself, a draft order checked against the signed total. |
| [retail/woocommerce/](../../retail/woocommerce/) | A shop at a merchant's own address: an address checked to be public, tax worked out exactly from the store's rates, an order made pending and checked before it counts. |

Every `order/1` adapter merged here is in [contracts/README.md](../contracts/README.md).

## The kit for `order/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createOrderApp(kit, { connect, status, location, menu, quote, order, orderState, confirm, cancel })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `mayForward`, `deadlines`. |
| `readBasket(body, now)`, `readMethod(body, allowed)`, `readOrderExtras(body, basket)`, `readCustomer(body)` | What BizPlug asked, checked; a 400 that names the field otherwise. |
| `contractOffers(kit, "order_offer")`: `draft`, `sign`, `read`, `same`, `expired` | The offer's fixed part, the signed envelope, and your own offer read back at `/v1/order`. |
| `placeOnce(kit.store, { key, method, expired, work })` | One offer, one order. |
| `kit.refs.mint`, `kit.refs.open`, `unknownOrder()` | An order id that carries what you need later; the 404 for anyone else's. |
| `parseHours`, `isOpen`, `hhmm`, `validZone` | Opening hours as a business types them, in its time zone. |
| `toMinor`, `fromMinor`, `priceable` | Money in minor units, or null. |
| `MENU_ID`, `MAX_LINES`, `MAX_QUANTITY`, `MAX_OPTIONS` | The contract's limits. |

The contract itself is [order-1.md](../contracts/order-1.md), and it wins wherever this guide and it disagree.
