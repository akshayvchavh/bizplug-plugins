# PitchBook adapter (`track/1`, DRAFT)

**Status: DRAFT, deployed, not listed.** BizPlug runs it at `https://adapters.bizplug.ai/pitchbook` since 16 December
2026; it is listed, so that a business can connect it, once it has run with a real key. Built against the [`track/1`](../../kit/contracts/track-1.md) DRAFT
contract and the [kit](../../kit/README.md). Every test runs against a stand-in built from PitchBook's published API
reference; nothing here has run with a real PitchBook key yet. See [To verify](#to-verify-with-a-pitchbook-key).

[PitchBook](https://pitchbook.com) sells data on private companies, their funding and their investors. This adapter
lets a startup directory, an accelerator or a fund that has **its own PitchBook API contract** show the startups it
lists, with their PitchBook profile and funding, in its BizPlug plug-in (industry Startup Directories), so that an
investor asking ChatGPT or Claude finds them by sector, city or what they do.

This code is open source. **PitchBook's API and data are not open:** the API is a contract of its own beside a
PitchBook login, with a key and credits bought from PitchBook. BizPlug is not affiliated with PitchBook, and no
PitchBook data is in this repository: the companies in the tests are made up.

| Listing (draft) | Contract | Answers at | What a directory gets |
| --- | --- | --- | --- |
| [`listing/pitchbook.json`](listing/pitchbook.json) | `track/1` | `<ADAPTER_BASE_URL>/pitchbook` | The startups it names, at most 60, with sector, description, facts and, if it chooses, funding |

## Try it

Node 22.18 or later, no install, no account, nothing leaves your machine:

```bash
cd community/integrations/startup-ecosystem/pitchbook
npm run demo        # the adapter on 127.0.0.1 with a stand-in for PitchBook, BizPlug played against it over HTTP
npm test            # the adapter's tests, no network
npm run dev         # the adapter against the real PitchBook, on your machine (needs an API key)
```

PitchBook gives a **sandbox key** on request (ask your account manager). It answers at the same address, for the
companies `GET /sandbox-entities` lists.

## Before you connect: may you show this data?

The plug-in shows what this adapter answers to anyone who asks in ChatGPT or Claude. Whether your PitchBook contract
allows that is between you and PitchBook: ask your account manager, in writing. The connect form asks, and the adapter
refuses to connect without a yes. That answer is yours; the adapter cannot check it.

## Connecting (`connect.kind: "fields"`)

| Field | | |
| --- | --- | --- |
| `api_key` | required | Sent only to PitchBook, as `Authorization: PB-Token`; kept only inside the sealed connection token. |
| `directory_name` | required | What the directory is called. |
| `companies` | required | The startups it lists, at most 60: PitchBook IDs (`12345-67`), PitchBook profile links or websites, separated by commas, spaces or line breaks. |
| `show` | required | `Profile only`, or `Profile and funding`. |
| `display_rights` | required | `Yes, our PitchBook contract allows it`; anything else is refused. |
| `website` | optional | The directory's https site. |

Every startup must be exactly one company in PitchBook. One that is not found, or a website that several companies
share, is named in the error, with the IDs to choose from. To change the list, connect again.

## What each call does

| track/1 | PitchBook | Notes |
| --- | --- | --- |
| `POST /v1/connect` | `GET /companies/search?companyNames=` | Checks the key and finds every startup's ID. |
| `GET /v1/status` | `GET /companies/search` for one startup | A key PitchBook stops accepting answers 401: connect again. |
| `GET /v1/organization` | | The directory's name and site. `directory: true`, no events, **no request kinds and no verifiers**. |
| `GET /v1/directory` | `/companies/search`, then per startup `/bio`, `/industries` and, with funding, `/most-recent-financing` | Below. |
| `POST /v1/lookup`, `POST /v1/request` | | `NOT_FOUND` and `409 unavailable`: PitchBook holds neither the directory's records nor its inbox. Because the organization names no verifier and no request kind, BizPlug keeps its own look-ups and sends requests by email, as without the adapter. |

A listing has the company's name and website, its primary industry group as the category, and one description:

> Developer of scheduling software for clinics. Founded 2023. Based in Charlotte, United States. Verticals: HealthTech,
> SaaS. Raised USD 4.3M in total. Last round: Seed Round, November 2026, USD 3M. Source: PitchBook.

- Only a **completed** last round is shown. An amount PitchBook estimates says "about".
- No valuation, investor, person, email or phone is asked for. A listing's id is a keyed hash, not the PitchBook ID.
- A search looks through the directory's own startups only. What a person types is never sent to PitchBook.

**It takes the place of the published list.** While it is connected, BizPlug's `find_members` answers from this
adapter. The emails, phone numbers and cohorts of the list published in the portal are then not in those answers.
`rank_members` (a shortlist for a thesis) still reads the published list, so keep it up to date.

## Credits and limits

In the example of PitchBook's reference, a search costs 0 credits, and a profile, the industries and the last financing
1 each the first time and 0 for a refresh. A directory of 60 then costs 120 credits for the profile, or 180 with
funding. Your contract decides: `GET /calls/costs` answers your own prices.

- Names and websites are read again after an hour; the rest once a day. They are kept in the process's memory only,
  never in the store, so a restart, or a second instance, reads them again.
- The reference's example allows 25 credits a minute, so a long list takes several minutes to fill the first time. All
  profiles are read first, then the sectors, then the rounds. At the rate limit (429) the adapter shows what it has,
  the other startups by name and website, and goes on at a call a minute later.
- Without credits (402), names and websites stay and PitchBook is not asked for an hour. An endpoint the contract does
  not include (403) is left out for a day.

## Settings

None beyond the kit's ([Deploy](../../kit/README.md)). `PITCHBOOK_API_BASE` (default `https://api.pitchbook.com`)
points the adapter at a stand-in.

## Conformance

`kit/bin/conform.ts --contract track/1 --write` against the stand-in passes 15 of 15 checks. It skips the events and the
request: the adapter has neither.

## To verify with a PitchBook key

Checked against the live API without a key: an unknown key answers `401 { reason, message }`. Everything else is from
the [reference](https://documenter.getpostman.com/view/5190535/TzCV1iRc):

1. That Company Search finds a company by its website as written there, with and without `www.`, and by its ID, 25 at a
   time.
2. The largest `perPage` (the reference has a limit and does not give it; 25 is its own example).
3. What a refresh is, so when a record costs a credit again.
4. That `COMP` is the only status code of a completed financing.
5. What `/most-recent-financing` answers for a company without one (taken as a 404, or no completed round).
6. What PitchBook wants written as the source, and whether a link is needed.
