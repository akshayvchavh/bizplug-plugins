# Guides for the adapter kit

One page for each thing you can connect to a BizPlug plug-in with the [adapter kit](../README.md), and one line for each thing you have to do on the way. Start here.

An adapter connects a business's own system to its plug-in by one **contract**. Pick the contract by what the business sells, not by its software: a salon on any scheduling tool is `appt/1`, a shop on any platform is `order/1`. Then follow that contract's guide. Each one goes the same way: one command makes an adapter that already passes its tests, you make three files yours, and you check the result the way BizPlug will call it.

You need no access to BizPlug to build and test an adapter: no account, no key, no database. Node.js 22.18 or later is all.

## A guide for each contract

| The business sells | Contract | Guide | Starter | Status |
| --- | --- | --- | --- | --- |
| Nights: hotels, vacation rentals | [`stay/1`](../../../../integrations/stay-1.md) | [Build an adapter for another booking system](../GUIDE.md) | [stay-1](../starters/stay-1/) | **Live** |
| A basket from a menu or a catalog: restaurants, shops | [`order/1`](../contracts/order-1.md) | [Build an `order/1` adapter](order-1.md) | [order-1](../starters/order-1/) | DRAFT, called from plug-in 0.99.0 |
| A table: restaurants and bars, beside `order/1` | [`table/1`](../contracts/table-1.md) | [Build a `table/1` adapter](table-1.md) | [table-1](../starters/table-1/) | DRAFT, called from plug-in 0.102.0 |
| Time with someone: dental, beauty, fitness, legal, demos | [`appt/1`](../contracts/appt-1.md) | [Build an `appt/1` adapter](appt-1.md) | [appt-1](../starters/appt-1/) | DRAFT, called from plug-in 0.100.0 |
| A priced job: cleaning, plumbing, HVAC, moving, catering | [`quote/1`](../contracts/quote-1.md) | [Build a `quote/1` adapter](quote-1.md) | [quote-1](../starters/quote-1/) | DRAFT, called from plug-in 0.101.0 |
| Tickets for a date: tours, attractions, shows | [`activity/1`](../contracts/activity-1.md) | [Build an `activity/1` adapter](activity-1.md) | [activity-1](../starters/activity-1/) | DRAFT, called from plug-in 0.101.0 |
| Something for a range of time: cars, bikes, rooms, equipment | [`rental/1`](../contracts/rental-1.md) | [Build a `rental/1` adapter](rental-1.md) | [rental-1](../starters/rental-1/) | DRAFT, called from plug-in 0.101.0 |
| Records, not a sale: a directory, a look-up, a request | [`track/1`](../contracts/track-1.md) | [Build a `track/1` adapter](track-1.md) | [track-1](../starters/track-1/) | DRAFT, called from plug-in 0.101.0 |
| Nothing: a person handed to a CRM or a help desk | [`lead/1`](../contracts/lead-1.md) | [Build a `lead/1` adapter](lead-1.md) | none | DRAFT, not called yet |
| A payment on the business's own payment account | [`payment/1`](../contracts/payment-1.md) | [How to use `payment/1`](../HOWTO-payment-identity.md#part-1-payment1) | none | DRAFT, not called yet |
| Proof of who an agent acts for, or a person's sign-in | [`identity/1`](../contracts/identity-1.md) | [How to use `identity/1`](../HOWTO-payment-identity.md#part-2-identity1) | none | DRAFT, not called yet |

Which contract fits which industry, and every adapter merged for each: [contracts/README.md](../contracts/README.md). Which plug-in version calls which contract: [COMPATIBILITY.md](../COMPATIBILITY.md). A **DRAFT** contract may still change until it is published.

Not sure which contract? Ask what the customer gets at the end. A booking for nights is `stay/1`; a time slot with a person is `appt/1`; a start time with tickets per category is `activity/1`; a thing rented from one time to another is `rental/1`; a basket is `order/1`; an estimate for work is `quote/1`; an answer about a record the organization holds is `track/1`.

## A guide for each thing you do

These are the same for every contract. Each is written once, and the contract guides link to it.

| You want to | Read |
| --- | --- |
| See an adapter work before you write anything | [Try it](../README.md#try-it) |
| Make a new adapter with one command | [Build an adapter in an afternoon](../GUIDE.md#build-an-adapter-in-an-afternoon) |
| Connect a business by an API key | [The connection](../GUIDE.md#step-4-the-connection) |
| Connect a business by a sign-in on the system's own pages (OAuth) | [A sign-in instead of a key](../GUIDE.md#a-sign-in-instead-of-a-key) |
| Keep an access token the system gives only a few of | [An access token that must be kept](../GUIDE.md#an-access-token-that-must-be-kept) |
| Reach a system that is an MCP server instead of a REST API | [The system is an MCP server](../GUIDE.md#the-system-is-an-mcp-server), then [mcp-servers/](../../mcp-servers/README.md) |
| Write the calls to the system's API so that a failure is never a double booking | [The booking system's API](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts) |
| Pass money on exactly, or not at all | [Money](../GUIDE.md#money) |
| Understand why an adapter has no database | [Why there is no database](../README.md#why-there-is-no-database) |
| Decide whether you need a store, and which | [The store](../README.md#the-store) |
| Run the adapter against the real system on your machine | [Development mode](../README.md#development-mode) |
| Check a running adapter as BizPlug will call it | `node kit/bin/conform.ts --help`, and step 6 of each contract's guide; for `stay/1` also [BizPlug's conformance test](../GUIDE.md#step-8-bizplugs-conformance-test) |
| Deploy one adapter, or several in one process | [Deploy](../README.md#deploy) |
| Write the listing and open the two pull requests | [Deploy and list it](../GUIDE.md#step-9-deploy-and-list-it), and [the rules a listing follows](../../../../integrations/README.md) |
| Go through what is yours to secure | [Security checklist](../GUIDE.md#security-checklist), and what the kit does by itself: [Security](../README.md#security) |
| Change the secret key without ending connections | [Changing the secret key](../README.md#changing-the-secret-key) |
| Keep the adapter in a repository of your own | [Your own repository](../GUIDE.md#your-own-repository) |
| Bring a copy of the kit up to date | [CHANGELOG.md](../CHANGELOG.md): each entry ends with what an adapter has to change |
| Find out why a call is refused | [When something fails](../GUIDE.md#when-something-fails) |
| Tell a business how to connect your adapter | [Connecting an adapter: onboarding for a business](../../README.md#connecting-an-adapter-onboarding-for-a-business) |
| Choose a system that is worth an adapter | [PLATFORMS.md](../../PLATFORMS.md) |

## The path, whatever the contract

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations
node kit/bin/new.ts acme --contract appt/1 --name "Acme Scheduling"     # 1. a complete adapter for an imaginary system
cd appointments/acme
npm test                                                                # 2. passes before you change anything
npm run demo                                                            # 3. BizPlug's part played against it
```

4. Make three files yours, in this order: `src/system.ts` (the calls to the real API), `test/helpers.ts` (a stand-in that answers as its documentation says) and `src/app.ts` (only where the real system differs).
5. Check it as BizPlug will: `npm run demo -- --keep`, then `node ../../kit/bin/conform.ts <its address> --contract appt/1 --dev --insecure-local --field api_key=<the stand-in's key> --write`.
6. Run it against the real system on your machine: `npm run dev`, and the same check with a real key and without `--write`.
7. Open a pull request with your folder. Deploy it, run it against a real account, then open a second one with the listing.

## Where everything is

| | |
| --- | --- |
| [README.md](../README.md) | What the kit is and does: tokens, the store, security, deploying, development mode. |
| [GUIDE.md](../GUIDE.md) | The `stay/1` guide, and everything every adapter shares, step by step. |
| [guides/](.) | This page, and a guide for each other contract. |
| [contracts/](../contracts/README.md) | Each contract's page and its OpenAPI file. The contract wins wherever a guide and it disagree. |
| [starters/](../starters/) | A complete adapter for each contract, around an imaginary system: what `new.ts` copies. |
| [example/](../example/) | Whole adapters in one file each, for reading: `stay/1`, `payment/1`, `identity/1`, `lead/1`. |
| [bin/](../bin/) | `new.ts` makes an adapter, `conform.ts` checks one, `play.ts` plays BizPlug's part for `stay/1`, `keys.ts` makes keys. |
| [src/](../src/) | The kit itself. Everything is imported from `src/index.ts`. |

## Not an adapter?

An adapter is one of several ways to add to BizPlug. The others have pages of their own at the top of this repository:

| You want to | Read |
| --- | --- |
| Add an industry: one JSON file, no code | [INDUSTRIES.md](../../../../INDUSTRIES.md) |
| List your own MCP server or tool in the marketplace | [CONTRIBUTING.md](../../../../CONTRIBUTING.md) |
| Add a colour theme for the card | [THEMES.md](../../../../THEMES.md) |
| Build a menu layout for the card | [LAYOUTS.md](../../../../LAYOUTS.md) |
| Call a plug-in's tools yourself | [TOOLS.md](../../../../TOOLS.md) |
| Set up, configure and test a plug-in | [SETUP.md](../../../../SETUP.md) |
