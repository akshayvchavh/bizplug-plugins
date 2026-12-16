# Build a `lead/1` adapter: a person handed to a CRM or a help desk

This guide shows how to build a [`lead/1`](../contracts/lead-1.md) adapter: it hands a person who asked a business for something in a chat to the business's own system, as that person's record with one message on it.

`lead/1` is a **DRAFT** that BizPlug does not call yet. The listing check does not accept it, `node kit/bin/new.ts` has no starter for it and `node kit/bin/conform.ts` does not cover it. You can build and test an adapter against the kit today; you cannot connect one to a plug-in yet.

**Check first that you need one.** BizPlug already sends a plug-in's requests to some systems itself, through destinations a business sets up in the portal (Twenty, HubSpot, Notion, Trello, Airtable). A business on one of those needs no adapter. `lead/1` is for a system BizPlug has no destination for.

What is the same for every contract is not repeated here: the connection token, BizPlug's signature, the store, deploying and the security checklist are in the [implementation guide](../GUIDE.md) and the [kit's README](../README.md). Every other guide is in the [list of guides](README.md).

- [What you are building](#what-you-are-building)
- [Before you start](#before-you-start)
- [Step 1: try the example](#step-1-try-the-example)
- [Step 2: write the adapter](#step-2-write-the-adapter)
- [Step 3: the rules of `deliver`](#step-3-the-rules-of-deliver)
- [Step 4: test it](#step-4-test-it)
- [Which adapter to read](#which-adapter-to-read)
- [The kit for `lead/1` at a glance](#the-kit-for-lead1-at-a-glance)

## What you are building

```mermaid
sequenceDiagram
    autonumber
    participant B as BizPlug
    participant A as Your adapter
    participant S as The business's system

    Note over B,S: The person confirmed in the chat what is sent, and to whom
    B->>A: POST /v1/lead with the person, the message and what they agreed to, signed
    Note over A: every field the contract names and no other? this lead id for the first time?
    A->>S: is there a record with this email?
    A->>S: make the record if there is none, then add the message
    A-->>B: received, with the system's reference and created or matched
```

The contract has three calls: connecting (`/v1/connect`), `GET /v1/status` and `POST /v1/lead`. Four promises make up the rest:

- **One lead id, one lead.** However often a lead is sent, the person gets one record and one message.
- **No duplicates, and nothing overwritten.** A person whose email the system already holds keeps their record, with every field as the business has it. The message is added to it.
- **Nothing is read back.** No call looks a person up, lists records or says what the system holds about anybody.
- **Only after the person said yes.** A lead carries the statement the person agreed to, and when.

There is no price, so there is no signed offer.

## Before you start

- **Node.js 22.18 or later.** It runs TypeScript as it is: there is no build step and no `npm install`.
- **git**, and the system's API documentation.

Check first what the system's API can do:

| `lead/1` | The API must be able to | If it cannot |
| --- | --- | --- |
| Find a person | Look a record up by email, whatever the case of its letters | There is no adapter to build: without it every lead risks a second record. Do not rely on the system's own "create or update" unless it documents what it matches on. |
| Make a person | Create a record with a name, an email and a phone | There is no adapter to build. |
| Add a message | Put plain text on a record (a note, a comment, a conversation) without changing the record | There is no adapter to build. |
| Narrow access | Give a key or a role that can do these three things and nothing else | Say in your README what the access you ask for can also do. |

## Step 1: try the example

[`example/lead.ts`](../example/lead.ts) is a whole adapter in one file. Its system is a stand-in kept in memory, so nothing leaves your machine.

```bash
git clone https://github.com/msg2ai/bizplug-plugins
cd bizplug-plugins/community/integrations/kit
node example/lead.ts --dev          # http://127.0.0.1:8787
```

In another terminal. In development mode the adapter accepts `BizPlug-Signature: test` in place of BizPlug's real signature; on a server it never does.

```bash
call() { curl -s -H 'BizPlug-Signature: test' -H 'BizPlug-Contract: lead/1' -H 'content-type: application/json' "$@"; }

call -X POST localhost:8787/v1/connect -d '{"fields":{"key":"demo-key"}}'      # answers a connection_token
TOKEN=<that token>

call -H "authorization: Bearer $TOKEN" -X POST localhost:8787/v1/lead -d '{
  "lead_id": "bplead_0001abcd",
  "customer": { "name": "Sara Khan", "email": "sara@newco.example" },
  "source": "Harbour Dental plug-in: asked for a call back",
  "message": "I would like a quote.",
  "consent": { "statement": "Send my name, email and message to Harbour Dental so they can contact me.",
               "confirmed_at": "<now, as 2027-03-01T12:00:00Z>" } }'
```

```json
{"state":"received","lead_id":"bplead_0001abcd","reference":"card_OrorftSpzbgu","record":"created"}
```

Send the same lead again and the answer is the same, with nothing written a second time. `consent.confirmed_at` must be within the last 24 hours, so give the time it is now.

## Step 2: write the adapter

An adapter gives `createLeadApp` three functions. The kit does the rest: BizPlug's signature on every call, the routes, reading the lead, and one lead for each lead id.

```ts
import { bad, createKit, createLeadApp, json, loadKitConfig, main, type AdapterModule } from "../../kit/src/index.ts";

type Connection = { apiKey: string };        // what a business gives when it connects

export const acme: AdapterModule = {
  id: "acme",
  create(env, deps) {
    const cfg = loadKitConfig(env, { id: "acme", tokenPrefix: "acm" });
    const kit = createKit<Connection>(cfg, deps);
    const handle = createLeadApp<Connection>(kit, {
      async connect(body) { /* check the key with the system, then kit.tokens.issue(...) */ },
      async status(conn) { /* ask the system, so a key that stopped working shows as a 401 */ },
      async deliver(conn, lead) {
        // find the person by email or make their record, add the message, and answer:
        return { reference: "<the system's id for the record>", record: "created" /* or "matched" */ };
      },
    });
    return { cfg, handle, contract: "lead/1" };
  },
};

await main([acme]);                          // node src/server.ts --dev
```

Put the calls to the system in a file of their own (`src/system.ts`) and a stand-in for it in `test/helpers.ts`, as every adapter on the kit does: the client's five rules and the stand-in are described in the [implementation guide, steps 2 and 3](../GUIDE.md#step-2-the-booking-systems-api-srcpmsts). There is no starter to copy for `lead/1`; start from [`example/lead.ts`](../example/lead.ts), or from the [Twenty adapter](../../mcp-servers/twenty/) where the system is an MCP server.

What the kit has done before `deliver` runs:

- **The lead is read strictly** (`readLead`). A field the contract does not name is a 400, and so is a text longer than its limit. Nothing is cut, because what reaches the business must be what the person confirmed. Tags and control characters are taken out of every text.
- **The lead id is claimed** (`placeOnce`). `deliver` is called once for each lead id, on any number of instances, for 24 hours. A repeat answers what the first call answered. The same id with another person or message is a 400.
- **Nothing of the lead is kept.** Under a name made from the lead id with the adapter's own key, the store keeps the answer and a hash that tells a repeat from another lead: no name, no email, no message.

## Step 3: the rules of `deliver`

1. **Find before you make.** Look for the person's record by email, in any case of its letters, before you make one.
2. **Never change a record that was there.** A matched record keeps its name, phone, company and every other field. What the lead says that differs is in the message, where the business reads it.
3. **Keep the message plain.** The person's words reach the system as text: never as HTML, as markup the system would draw (a link, a picture), or as a field of the record. Put the source, the message and the consent statement with its time into that one message.
4. **Answer the reference and what happened.** `reference` is the system's own id for the record: at most 128 letters, digits, `.`, `_`, `:` or `-`. `record` is `created` or `matched`. Anything else, and the kit answers 503.
5. **Say nothing more.** An answer and an error never carry a name, an email or any field of a record. Error messages are your own sentences.
6. **Be exact about failure.** Throw `new AdapterError("unavailable", ...)` only when the system certainly made nothing: the lead may then be sent again at once. After any other error the lead id stays claimed for two minutes, so a retry cannot leave two messages.

`record: "matched"` says that the business already knew this email. BizPlug never shows it to the customer or gives it to the assistant, and your adapter must not put it anywhere else.

## Step 4: test it

The kit's own test of the contract is [`test/lead.test.ts`](../test/lead.test.ts): a lead read strictly, one lead for each lead id, a matched record left as it was, nothing read back. Write the same promises for your adapter against your stand-in, with `createCaller` playing BizPlug's part, signature included:

```bash
npm test                    # in your adapter's folder: no network, no account
node src/server.ts --dev    # then the calls of step 1, against the real system on a test account
```

Write in your README's **Not verified** section what you could not run. A stand-in written from documentation proves the adapter against your reading of the documentation, and nothing more.

Deploying is the same for every adapter ([Deploy](../README.md#deploy)). There is no listing to write yet: the listing check does not accept `lead/1`.

## Which adapter to read

| Read | For |
| --- | --- |
| [example/lead.ts](../example/lead.ts) | A whole `lead/1` adapter in one file, around a stand-in system. |
| [mcp-servers/twenty/](../../mcp-servers/twenty/) | A CRM reached over its own MCP server with `McpClient`: the person found by email or made, the lead as a note on them. Run against a stand-in only. |

## The kit for `lead/1` at a glance

Everything is imported from `kit/src/index.ts`.

| | |
| --- | --- |
| `createLeadApp(kit, { connect, status, deliver })` | The routes around your functions. Also `connectToken`, `pages`, `disconnected`, `deadlines`. |
| `readLead(body, now)`, `type Lead` | A lead, read strictly; a 400 that names the field otherwise. |
| `leadMark(lead)` | A short name for what a lead says: a repeat of a lead id has the same one. |
| `LEAD_ID`, `LEAD_REFERENCE`, `LEAD_RECORDS` | The forms of a lead id and of a reference, and `created` or `matched`. |
| `MAX_LEAD_MESSAGE`, `MAX_LEAD_SOURCE`, `MAX_LEAD_CONSENT`, `LEAD_CONSENT_MS` | The contract's limits. |
| `McpClient` | For a system that is an MCP server ([mcp-servers/](../../mcp-servers/README.md)). |
| `createCaller`, `MemoryKv` | For tests: BizPlug's side, and a store in memory. |

The contract itself is [lead-1.md](../contracts/lead-1.md), and it wins wherever this guide and it disagree.
