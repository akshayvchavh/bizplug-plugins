// The adapter against the real Kalshi, from your machine, with nothing to set: searches, reads a market and its month.
//   node scripts/try.ts "fed decision"        words, a category (category:weather) or a Kalshi address
import { createCaller, devKeys, loadPrivateKey, run } from "../../../kit/src/index.ts";
import { adapter } from "../src/app.ts";

const asked = process.argv.slice(2).join(" ") || "fed decision";
const category = /^category:(\w+)$/.exec(asked)?.[1];
const port = Number(process.env.PORT) || 8798;
const running = await run([adapter], { argv: ["--dev"], port, quiet: true });
const bizplug = createCaller({ baseUrl: `http://127.0.0.1:${port}`, listing: running.apps[0].cfg.listingId, key: loadPrivateKey(devKeys().BIZPLUG_DEV_SIGNING_KEY), kid: "bizplug-dev", contract: "market/1" });
const from = Date.now();
const r = await bizplug.call("GET", `/v1/markets?${category ? `category=${category}` : `q=${encodeURIComponent(asked)}`}`);
console.log(`${r.status} in ${Date.now() - from} ms`);
for (const m of r.json?.markets ?? []) {
  console.log(`\n${m.title} (${m.subtitle ?? ""}) [${m.id}] ${m.category}, ${m.shape}, ${m.status}, closes ${m.closes_at}, ${m.volume} traded`);
  for (const o of m.outcomes.slice(0, 8)) console.log(`   ${o.chance === null ? "  no price" : `${(o.chance * 100).toFixed(1)}%`.padStart(10)}  ${o.name}`);
}
const first = r.json?.markets?.[0];
if (first) {
  const h = await bizplug.call("GET", `/v1/markets/${first.id}/history?outcome=${first.outcomes[0].id}&days=30`);
  console.log(`\nhistory of ${first.outcomes[0].id}: ${h.status}, ${h.json?.points?.length} days, last ${JSON.stringify(h.json?.points?.at(-1))}`);
} else console.log(r.text.slice(0, 400));
await running.close();
process.exit(0);
