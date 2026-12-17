/** What this adapter reads from its environment beyond what every adapter reads (the kit's README: Deploy). */
import { loadKitConfig, serviceUrl, type Env, type KitConfig } from "../../../kit/src/index.ts";

export type Config = KitConfig & {
  /** PitchBook's API, without a closing slash. Production and sandbox share it: the key decides which answers. */
  api: string;
};

export function loadConfig(env: Env = process.env): Config {
  // The id is the listing's id and the path under a shared address; the prefix is what a connection token starts with.
  const kit = loadKitConfig(env, { id: "pitchbook", tokenPrefix: "pbk" });
  // Every directory's API key is sent there: never over plain http to another machine.
  return { ...kit, api: serviceUrl(env.PITCHBOOK_API_BASE?.trim() || "https://api.pitchbook.com", "PITCHBOOK_API_BASE", kit.local).replace(/\/+$/, "") };
}
