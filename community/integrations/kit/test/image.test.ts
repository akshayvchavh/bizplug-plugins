// The one hosted service (server.mts) and its image (Dockerfile) name the same adapters: an adapter that is served and not
// copied stops the whole service at its start, every other adapter with it.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const at = (file: string) => new URL(`../../${file}`, import.meta.url);

test("image: every adapter server.mts serves is copied by the Dockerfile", () => {
  const served = [...new Set([...readFileSync(at("server.mts"), "utf8").matchAll(/from "\.\/([a-z0-9-]+\/[a-z0-9-]+)\/src\//g)].map((m) => m[1]))];
  const copied = readFileSync(at("Dockerfile"), "utf8").split("\n");
  assert.ok(served.length > 30, `only ${served.length} adapters found in server.mts`);
  for (const dir of served) {
    assert.ok(existsSync(at(`${dir}/package.json`)), `${dir} has no package.json`);
    for (const line of [`COPY ${dir}/package.json ${dir}/`, `COPY ${dir}/src ${dir}/src`]) assert.ok(copied.includes(line), `the Dockerfile lacks: ${line}`);
  }
});
