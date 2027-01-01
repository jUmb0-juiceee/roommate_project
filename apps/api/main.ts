import "reflect-metadata";
import { streams } from "./stream";

import { NestFactory } from "@nestjs/core";
import { Controller, Module, Get, All, Req, Res } from "@nestjs/common";

import type { Request, Response } from "express";

import { sharedLimit } from "./throttle";
import { rateLimit } from "express-rate-limit";
import { configuration } from "./environment";
import { docs } from "./openapi";
import { Metrics, Jobs, sessionHash, observe, failure } from "./operations";
import { routes, demo, type SessionUser } from "./routes";
import { db, first, sql, atomic, check, fail } from "./db";
import "./identity";
import { collectDeleted } from "./media";
import "./people";
import "./housing";
import "./groups";
import "./journey";
import "./admin";
import "./settings";
import "./shares";
import "./social";
import "./workspace";
import "./ledger";
import "./joining";
import { activity } from "./activity";
const { origin, port, test, worker } = configuration(process.env);
@Controller()
class Api {
  @Get("health/live") live() {
    return { ok: true };
  }
  @Get("health/ready") async ready() {
    try {
      await db.$queryRaw`select id from city limit 1`;
    } catch {
      fail("Сервис временно недоступен", 503);
    }
    return {
      ok: true,
      demo,
      test,
    };
  }
  @All("*path") async handle(@Req() req: Request, @Res() res: Response) {
    const path = req.method + " " + req.path.slice(8);
    try {
      const r = routes.get(path) ?? fail("Нет маршрута", 404);
      const write = req.method === "POST";
      if (write)
        check(
          req.headers.origin === origin && req.headers["x-roommate"] === "1",
          "Запрос отклонён",
          403,
        );
      const handler = await r.prepare(write ? req.body : req.query);
      const token = sessionHash(req);
      const execute = async () => {
        const u = !req.headers.cookie
          ? undefined
          : await first<SessionUser>(
              sql`select a.id,a.role,a.state,a.name,s.token from session s join account a on a.id=s.uid where token=${token} and expires>now() and status='active'`,
            );
        if (r.access !== "public") {
          check(u, "Войдите в аккаунт", 401);
          check(
            r.access === "user" ||
              u.role === "admin" ||
              (r.access === "staff" && u.role === "moderator"),
            "Нет прав",
            403,
          );
        }
        const value = await handler(u || {}, req, res);
        if (write) await activity(path, u || {}, value);
        return value;
      };
      const result = write ? await atomic(execute) : await execute();
      if (path === "POST account/delete")
        void collectDeleted().catch(() =>
          console.error("Media cleanup pending"),
        );
      if (!res.headersSent) res.status(200).send(result ?? { ok: true });
    } catch (e) {
      failure(e, res);
    }
  }
}
@Module({
  controllers: [Api],
  providers: [
    Metrics,
    ...(worker === "inline" ? [Jobs] : []),
    { provide: "MessageStreams", useValue: streams },
  ],
})
class App {
  async onApplicationShutdown() {
    if (worker === "external") await db.$disconnect();
  }
}
@Module({ providers: [Metrics, Jobs] })
class Worker {}
async function start() {
  if (worker === "worker") {
    await db.$queryRaw`select bucket from request_bucket limit 1`;
    const context = await NestFactory.createApplicationContext(Worker, {
      logger: ["error"],
    });
    context.enableShutdownHooks();
    return;
  }
  const app = await NestFactory.create<
    import("@nestjs/platform-express").NestExpressApplication
  >(App, { logger: ["error"] });
  app.setGlobalPrefix("api/v1");
  if (process.env.TRUSTED_PROXY)
    app.set("trust proxy", process.env.TRUSTED_PROXY);
  app.use(observe);
  if (process.env.RATE_STORE === "postgres") app.use(sharedLimit);
  else {
    const limiter = (limit: number) =>
      rateLimit({
        limit,
        windowMs: 60000,
        handler: (_req, res) =>
          res.status(429).json({
            code: 429,
            kind: "rate_limit",
            message: "Слишком часто. Повторите через минуту",
            requestId: res.locals.id,
          }),
      });
    app.use(
      ["/api/v1/auth/password", "/api/v1/auth/login", "/api/v1/auth/register"],
      limiter(process.env.APP_ENV === "test" ? 120 : 35),
    );
    app.use(
      [
        "/api/v1/messages/send",
        "/api/v1/interests",
        "/api/v1/reports",
        "/api/v1/media/upload",
      ],
      limiter(80),
    );
    app.use(limiter(2400));
  }
  app.useBodyParser("json", { limit: "8mb" });
  if (process.env.APP_ENV !== "production") docs(app);
  app.enableShutdownHooks();
  // Keep the upstream socket alive beyond the proxy's idle reuse window.
  app.getHttpServer().keepAliveTimeout = 65000;
  await app.listen(
    port,
    process.env.CONTAINER === "true" ? "0.0.0.0" : "127.0.0.1",
  );
}
start();
