import { createHash } from "node:crypto";
import { HttpException } from "@nestjs/common";
import type { Request, Response, NextFunction } from "express";
import { one, sql } from "./db";
import { failure, sessionHash } from "./operations";

function setting(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > 100000)
    throw Error("Invalid " + name);
  return value;
}
const limits = {
  global: setting("RATE_GLOBAL", 2400),
  auth: setting("RATE_AUTH", 35),
  write: setting("RATE_WRITE", 80),
  search: setting("RATE_SEARCH", 180),
};
export function policy(path: string) {
  if (["auth/password", "auth/login", "auth/register"].includes(path))
    return "auth";
  if (["messages/send", "interests", "reports", "media/upload"].includes(path))
    return "write";
  if (path === "people") return "search";
  return "global";
}

// Atomic fixed windows across replicas. Never trust a client-supplied user id.
export async function sharedLimit(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const path = req.path.slice(8).replace(/\/+$/, "");
  if (path === "health/live" || path === "health/ready") return next();
  const kind = policy(path);
  const ip = createHash("sha256")
    .update(req.ip ?? req.socket.remoteAddress ?? "unknown")
    .digest("hex");
  try {
    const { retry } = await one<{ retry: number }>(sql`
 with caller as (
 select coalesce((select uid from session where token=${sessionHash(req)} and expires>now()),${ip}::text) as subject
 ), keys as (
 select 'global:'||${ip}::text as k,${limits.global}::int as cap
 union all select ${kind}::text||':'||case when ${kind}::text='auth' then ${ip}::text else subject end,
 ${limits[kind]}::int from caller where ${kind}::text<>'global'
 ), counts as (
 insert into request_bucket as b(bucket,hits,expires)
 select k,1,now()+interval '60 seconds' from keys order by k
 on conflict(bucket) do update set hits=case when b.expires<=now() then 1 else b.hits+1 end,
 expires=case when b.expires<=now() then excluded.expires else b.expires end
 returning bucket,hits,expires
 )
 select coalesce(max(ceil(extract(epoch from expires-now()))) filter(where hits>cap),0)::int retry
 from counts join keys on k=bucket`);
    if (retry > 0) {
      res.set("Retry-After", String(retry));
      return failure(
        new HttpException("Слишком часто. Повторите позже", 429),
        res,
      );
    }
  } catch {
    res.set("Retry-After", "5");
    return failure(new HttpException("Сервис временно недоступен", 503), res);
  }
  next();
}
