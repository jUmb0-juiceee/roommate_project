import { isIP as requireProxyIp } from "node:net";
export function configuration(env: NodeJS.ProcessEnv) {
  const {
    ORIGIN: origin,
    APP_ENV: mode,
    DATABASE_URL: url,
    DEMO_MODE: demo,
  } = env;
  if (
    !origin ||
    !url ||
    !mode ||
    !["development", "production", "test"].includes(mode) ||
    !["true", "false", undefined].includes(demo)
  )
    throw Error("Invalid environment");
  let db, site;
  try {
    db = new URL(url);
    site = new URL(origin);
  } catch {
    throw Error("Invalid environment URL");
  }
  const database = decodeURIComponent(db.pathname).slice(1);
  if (
    !["postgres:", "postgresql:"].includes(db.protocol) ||
    !database ||
    site.origin !== origin ||
    !["http:", "https:"].includes(site.protocol) ||
    (demo === "true" && (mode !== "development" || database !== "room_demo")) ||
    (mode === "test" && !/^room_(test|load(_after|06)?)$/.test(database)) ||
    (mode === "production" &&
      (site.protocol !== "https:" ||
        env.PRODUCT_LAB !== undefined ||
        /^room_(demo|test|load|clean|restore|lab)/.test(database)))
  )
    throw Error("Unsafe environment");
  const port = Number(env.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid API_PORT");
  if (
    env.INTERNAL_METRICS &&
    (env.INTERNAL_METRICS !== "true" ||
      env.CONTAINER !== "true" ||
      mode !== "test" ||
      database !== "room_load06")
  )
    throw Error("Metrics require the isolated scale container");
  const worker = env.JOBS_MODE ?? "inline";
  if (
    !["inline", "external", "worker"].includes(worker) ||
    (env.INSTANCE_ID && !/^[a-z0-9-]{1,32}$/.test(env.INSTANCE_ID)) ||
    !["memory", "postgres"].includes(env.RATE_STORE ?? "memory") ||
    (env.TRUSTED_PROXY && !requireProxyIp(env.TRUSTED_PROXY))
  )
    throw Error("Invalid runtime settings");
  return {
    worker,
    origin,
    port,
    test: mode === "test" && database === "room_test",
  };
}
