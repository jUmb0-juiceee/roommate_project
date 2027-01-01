import {
  Injectable,
  HttpException,
  OnApplicationBootstrap,
  BeforeApplicationShutdown,
  OnApplicationShutdown,
} from "@nestjs/common";
import type { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { randomUUID, createHash } from "node:crypto";
import { observeTiming, exporter } from "./monitor";
import { delivery, expireEvents } from "./analytics";
import { streams } from "./stream";
import { collectDeleted } from "./media";
import { maintain } from "./maintenance";
import { route, empty, routes } from "./routes";
import { db, queryCount } from "./db";
export function sessionHash(req: Pick<Request, "headers">) {
  const candidates = (req.headers.cookie ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => /^rm(?:\s*=|$)/.test(c));
  const value =
    candidates.length === 1
      ? /^rm=([a-f0-9]{64})$/.exec(candidates[0])?.[1]
      : undefined;
  return createHash("sha256")
    .update(value ?? "")
    .digest("hex");
}
const instance = process.env.INSTANCE_ID ?? "local";
const stats = {
  requests: 0,
  denied: 0,
  errors: 0,
  limited: 0,
  totalMs: 0,
  jobs: 0,
  jobMs: 0,
  skips: 0,
  failures: 0,
  lastSuccess: null as string | null,
};
route(
  "GET admin/metrics",
  empty,
  async () => ({
    instance,
    ...stats,
    productEvents: delivery,
    stream: streams.metrics(),
    memory: process.memoryUsage().rss,
    sqlCalls: queryCount,
    uptimeSeconds: Math.floor(process.uptime()),
  }),
  "admin",
);
export function observe(req: Request, res: Response, next: NextFunction) {
  const requestId = randomUUID(),
    start = Date.now();
  res.locals.id = requestId;
  res.set({
    "Cache-Control": "private, no-store",
    "X-Roommate-Instance": instance,
    "X-Request-ID": requestId,
    "X-Content-Type-Options": "nosniff",
  });
  res.on("finish", () => {
    const key = req.method + " " + req.path.slice(8),
      ms = Date.now() - start,
      status = res.statusCode;
    stats.requests++;
    stats.totalMs += ms;
    if (status === 401 || status === 403) stats.denied++;
    if (status === 429) stats.limited++;
    if (status >= 500) stats.errors++;
    const path =
      routes.has(key) ||
      [
        "/api/v1/health/ready",
        "/api/v1/health/live",
        "/api/v1/messages/stream",
      ].includes(req.path)
        ? req.path
        : "other";
    observeTiming(path, status, ms);
    console.log(
      JSON.stringify({
        event: "http",
        instance,
        requestId,
        path,
        method: req.method,
        status,
        ms,
      }),
    );
  });
  next();
}
export function failure(e: unknown, res: Response) {
  const temporary =
    e instanceof Prisma.PrismaClientInitializationError ||
    (e instanceof Prisma.PrismaClientKnownRequestError &&
      (["P1001", "P1002", "P1017", "P2024", "P2034"].includes(e.code) ||
        (e.code === "P2010" &&
          ["40001", "40P01"].includes(String(e.meta?.code)))));
  const status =
    e instanceof HttpException
      ? e.getStatus()
      : e instanceof z.ZodError
        ? 400
        : temporary
          ? 503
          : 500;
  const kinds: Record<number, string> = {
    400: "validation",
    401: "unauthenticated",
    403: "forbidden",
    404: "unavailable",
    409: "conflict",
    413: "too_large",
    422: "invalid",
    429: "rate_limit",
    503: "temporary",
  };
  const message =
    e instanceof z.ZodError
      ? "Проверьте поля " + e.issues.map((x) => x.path.join(".")).join(", ")
      : status === 503
        ? "Сервис временно недоступен"
        : e instanceof HttpException && status < 500
          ? e.message
          : "Ошибка сервера";
  if (status >= 500)
    console.error(
      JSON.stringify({ event: "failure", requestId: res.locals.id, status }),
    );
  if (!res.headersSent)
    res.status(status).json({
      code: status,
      kind: kinds[status] ?? "internal",
      message,
      requestId: res.locals.id,
    });
}
@Injectable()
export class Jobs
  implements
    OnApplicationBootstrap,
    BeforeApplicationShutdown,
    OnApplicationShutdown
{
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private nextCleanup = 0;
  private tick() {
    if (this.running) return;
    this.running = this.run().finally(() => {
      this.running = undefined;
    });
  }
  private async run() {
    const start = Date.now();
    try {
      if (!(await maintain())) {
        stats.skips++;
        return;
      }
      if (start >= this.nextCleanup) {
        await collectDeleted();
        await expireEvents().catch(() =>
          console.error(JSON.stringify({ event: "product_expiry_failed" })),
        );
        this.nextCleanup = start + 300000;
      }
      stats.jobs++;
      stats.jobMs = Date.now() - start;
      stats.lastSuccess = new Date().toISOString();
      console.log(
        JSON.stringify({
          event: "maintenance",
          instance,
          ms: Date.now() - start,
        }),
      );
    } catch {
      stats.failures++;
      console.error(
        JSON.stringify({ event: "maintenance_failed", ms: Date.now() - start }),
      );
    }
  }
  onApplicationBootstrap() {
    this.tick();
    this.timer = setInterval(() => this.tick(), 60000);
    // In a standalone worker the timer owns the event loop.
    if (process.env.JOBS_MODE !== "worker") this.timer.unref();
  }
  async beforeApplicationShutdown() {
    clearInterval(this.timer);
    await this.running;
  }
  async onApplicationShutdown() {
    await db.$disconnect();
  }
}

@Injectable()
export class Metrics
  implements OnApplicationBootstrap, BeforeApplicationShutdown
{
  private close?: () => void;
  onApplicationBootstrap() {
    if (process.env.INTERNAL_METRICS === "true") this.close = exporter(stats);
  }
  beforeApplicationShutdown() {
    this.close?.();
  }
}
