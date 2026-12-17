# Booking systems

A business on BizPlug that takes bookings and payment on its own booking page can send guests there from its plugin in ChatGPT and Claude, with the home, the dates, the party and any add-ons already chosen (plugin version 0.151.0 and later).

Each booking system writes those links its own way. A file here says how one system does it, once, for every business that uses it. The business then gives only its own values in the BizPlug portal: its account, each home's id in the system, and its add-ons. **Nothing about a business goes in these files.**

A file is data, never code: BizPlug checks every value, runs nothing from it, and puts a business's values only where the file's placeholders and parameter names say. A file merged here is offered in the portal within about ten minutes.

## The systems

| System | Version | By |
| --- | --- | --- |
| [Lodgify](lodgify.json) | 1.0.0 | BizPlug |
| [OwnerRez](ownerrez.json) | 1.0.0 | BizPlug |
| [Guesty](guesty.json) | 1.0.0 | BizPlug |
| [Hostaway](hostaway.json) | 1.0.0 | BizPlug |
| [eviivo](eviivo.json) | 1.0.0 | BizPlug |
| [WP Booking System (WordPress)](wp-booking-system.json) | 1.0.0 | BizPlug |

## The format

Here is the Lodgify file, `lodgify.json`:

```json
{
  "id": "lodgify",
  "name": "Lodgify",
  "version": "1.0.0",
  "description": "Lodgify's checkout: the guest lands on the home's booking page with the dates, the party and any add-ons already chosen, then books and pays there.",
  "author": "BizPlug",
  "authorUrl": "https://www.bizplug.ai",
  "site": "https://www.lodgify.com",
  "address": "https://checkout.lodgify.com/{account}/{property}/addons",
  "fields": [
    {
      "key": "account",
      "label": "Account name",
      "hint": "In your Lodgify booking links, the part right after checkout.lodgify.com/.",
      "kind": "slug",
      "example": "your-account"
    },
    {
      "key": "currency",
      "label": "Currency",
      "hint": "The currency your booking page shows prices in, such as USD or EUR.",
      "kind": "currency",
      "example": "USD",
      "param": "currency",
      "optional": true
    }
  ],
  "property": {
    "label": "Property number",
    "hint": "In the home's booking link, the number right after your account name.",
    "kind": "digits",
    "example": "123456"
  },
  "params": {
    "check_in": "arrival",
    "check_out": "departure",
    "adults": "adults",
    "children": "children"
  },
  "addons": {
    "param": "addons",
    "item": "{addon}-{count}",
    "join": ",",
    "label": "Add-on number",
    "hint": "Open a home's booking page, add the add-on, and read the number before the dash after addons= in the address.",
    "kind": "digits",
    "example": "12345"
  },
  "notes": [
    "An add-on Lodgify charges once, or per night but not per piece (a pet fee, a gate pass), is added once whatever the number: set its most to 1, and the guest adds a second dog or car on the booking page."
  ]
}
```

- `id`: the file's name without `.json`: lower-case letters, digits and hyphens.
- `address`: the booking page, https, with `{property}` for the home's id in the system and `{key}` for a field. No `?`: the query is made from `params` and the fields. The host is fixed, or, for a system where every business has its own booking site, it is one field of kind `host`, whole: `https://{site}/...` (see the Guesty and Hostaway files). A placeholder is never part of a host name.
- `fields`: the values a business gives once: in the address as `{key}`, or sent as the query parameter `param`. `optional` only for a `param`.
- `property`: the home's id in the system, and how a business finds it. With `param`, the id is sent as that query parameter instead of `{property}` in the address, for a booking page shared by all of a business's homes (see the OwnerRez file).
- `params`: the query parameters for the stay: `check_in` and `check_out` (sent as YYYY-MM-DD), and optionally `adults`, `children` and `guests`.
- `addons` (optional): how chosen add-ons are sent: each as `item` (`{addon}` is its id in the system, `{count}` how many), joined with `join` (one of `, ; | +`) in the parameter `param`.
- Every value a business gives is one `kind`: `digits` (digits only), `slug` (lower-case letters, digits and hyphens), `code` (letters, digits, hyphens, dots and underscores), `currency` (a three-letter currency code, such as USD), `host` (a host name in lower case, such as book.example.com, without https://). Each example must be of its kind.
- `notes` (optional): what a business should know, shown with the system in the portal.

## Add a system

1. Find out how the system's booking page takes a stay: open a home's booking page from its own site, choose dates, guests and an add-on, and read the address.
2. Write `booking-systems/<id>.json` in the format above, with `author` (and optionally `authorUrl` and `github`) for the credit. Use made-up examples, never a real business's account or ids.
3. Check it: `npx tsx booking-systems/check-booking-system.ts booking-systems/<id>.json`. It prints a sample link: open it with real values of your own and check the page shows the dates, the party and the add-ons.
4. Open a pull request to [msg2ai/bizplug-plugins](https://github.com/msg2ai/bizplug-plugins) that changes only that file. A workflow runs the same check.
