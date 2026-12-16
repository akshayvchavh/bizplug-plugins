/** What this adapter reads from its environment beyond what every adapter reads (the kit's README: Deploy). */
import { loadKitConfig, serviceUrl, type Env, type KitConfig } from "../../../kit/src/index.ts";

export type Config = KitConfig & {
  /** Kalshi's public market data API with its version, without a closing slash. Read without a key. */
  api: string;
};

export function loadConfig(env: Env = process.env): Config {
  // market/1 has no connection, so the token prefix is never used; the kit asks every adapter for one.
  const kit = loadKitConfig(env, { id: "kalshi", tokenPrefix: "kls" });
  return { ...kit, api: serviceUrl(env.KALSHI_API_BASE?.trim() || "https://external-api.kalshi.com/trade-api/v2", "KALSHI_API_BASE", kit.local) };
}
