// The whole adapter on your machine in one command, with the tests' stand-in for PitchBook: no account anywhere, no
// database, no keys to make. It runs the adapter in development mode on 127.0.0.1 and plays BizPlug against it over
// HTTP, every request signed with the development key: connect, the directory, a search, a company the directory did
// not name, and a connection refused without the right to show the data. Nothing leaves this machine.
//   npm run demo                plays and exits (0 when everything answered as track/1 says)
//   npm run demo -- --keep      then keeps serving on 127.0.0.1 for your own calls
import { createServer } from "node:net";
import { createCaller, devKeys, loadPrivateKey, run, type Answer } from "../../../kit/src/index.ts";
import { RIGHTS, adapter } from "../src/app.ts";
import { FIELDS, fakePitchBook } from "../test/helpers.ts";

// The stand-in answers at the API's usual address, whatever this shell has set.
delete process.env.PITCHBOOK_API_BASE;

const keep = process.argv.includes("--keep");
const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
const running = await run([adapter], { argv: ["--dev"], port: Number(process.env.PORT) || (await freePort()), fetch: fakePitchBook().fetch, quiet: true });
const root = `http://127.0.0.1:${running.port}`;
const b = createCaller({ baseUrl: root, listing: "pitchbook", key: loadPrivateKey(devKeys().BIZPLUG_DEV_SIGNING_KEY), kid: "bizplug-dev" });
console.log(`PitchBook adapter (track/1 DRAFT) on ${root}, with a stand-in for PitchBook.\n`);

let failed = 0;
function step(name: string, r: Answer, ok: boolean, say: string) {
  if (!ok) failed++;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}: ${ok ? say : `${r.status} ${r.text.slice(0, 300)}`}`);
}

const no = await b.call("POST", "/v1/connect", { body: { fields: { ...FIELDS, display_rights: RIGHTS.no } } });
step("connect without the right to show the data", no, no.status === 400, "refused");
const c = await b.call("POST", "/v1/connect", { body: { fields: FIELDS } });
step("connect", c, c.status === 200, `"${c.json?.label}"; the API key travels sealed in the token`);
const token = c.json?.connection_token as string;
const s = await b.call("GET", "/v1/status", { token });
step("status", s, s.json?.ok === true, "ok");
const o = await b.call("GET", "/v1/organization", { token });
step("organization", o, o.json?.directory === true, `${o.json?.name}; a directory only`);
const d = await b.call("GET", "/v1/directory", { token });
step("directory", d, d.json?.total === 3, `${d.json?.total} startups`);
for (const l of d.json?.listings ?? []) console.log(`          ${l.name} (${l.category}): ${l.description}`);
const q = await b.call("GET", "/v1/directory?q=fintech", { token });
step('search "fintech"', q, q.json?.total === 1, q.json?.listings?.[0]?.name);
const e = await b.call("GET", "/v1/directory?q=Elsewhere", { token });
step("search a company the directory did not name", e, e.json?.total === 0, "nothing: PitchBook at large is not searched");

console.log(failed ? `\n${failed} step(s) failed.` : "\nEverything BizPlug needs answered.");
if (keep && !failed) {
  console.log(`Still serving on ${root}. Ctrl+C stops it.`);
  process.once("SIGINT", () => void running.close().finally(() => process.exit(0)));
} else {
  await running.close();
  process.exit(failed ? 1 : 0);
}
