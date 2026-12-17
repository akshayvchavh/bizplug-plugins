// Checks a booking system file the way BizPlug does. Usage, from the repository's root:
//   npx tsx booking-systems/check-booking-system.ts booking-systems/my-system.json
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { BOOKING_SYSTEMS, bookingSystemListProblems, systemLink, type BookingSystem } from "../source/booking-systems";

const file = process.argv[2];
if (!file) {
  console.error("usage: npx tsx booking-systems/check-booking-system.ts <system.json>");
  process.exit(1);
}
const system = JSON.parse(readFileSync(file, "utf8")) as BookingSystem;
const dir = join(process.cwd(), "booking-systems");
const others: BookingSystem[] = [...BOOKING_SYSTEMS];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
  if (resolve(dir, f) === resolve(file)) continue;
  try {
    const s = JSON.parse(readFileSync(join(dir, f), "utf8")) as BookingSystem;
    if (!others.some((o) => o.id === s.id)) others.push(s);
  } catch {}
}
const builtIn = BOOKING_SYSTEMS.find((s) => s.id === system.id);
const problems = builtIn && JSON.stringify(builtIn) === JSON.stringify(system)
  ? bookingSystemListProblems([system])
  : bookingSystemListProblems([...others, system]).filter((p) => p.startsWith(system.id + ":") || p.includes("used twice"));
if (basename(file) !== system.id + ".json") problems.push(`The file must be named ${system.id}.json, after its id.`);
if (problems.length) {
  console.error(problems.map((p) => "- " + p).join("\n"));
  process.exit(1);
}
// A sample link from the file's own examples, to open and check by hand.
const values = Object.fromEntries(system.fields.map((f) => [f.key, f.example]));
const sample = systemLink(system, { system: system.id, values, properties: { "home-1": system.property.example }, addons: system.addons ? [{ id: system.addons.example, name: "Sample", pick: "number", max: 2 }] : [] }, { unit: "home-1", check_in: "2027-01-10", check_out: "2027-01-12", adults: 2, children: 1 }, system.addons ? [{ id: system.addons.example, count: 2 }] : []);
console.log(`${system.name} is ok. A sample link: ${sample}`);
