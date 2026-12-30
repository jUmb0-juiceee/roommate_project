import "reflect-metadata";
import { maintain } from "./maintenance";
import { NestFactory } from "@nestjs/core";
import {
  Controller,
  Module,
  Get,
  All,
  Req,
  Res,
  HttpException,
} from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import type { Request, Response, NextFunction } from "express";
import { randomUUID, createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { routes, demo } from "./routes";
import { db, first, sql, atomic, check, fail } from "./db";
import { collectDeleted } from "./identity";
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
const origin = process.env.ORIGIN;
if (
  !origin ||
  !process.env.DATABASE_URL ||
  !["development", "production", "test"].includes(process.env.APP_ENV || "") ||
  (process.env.APP_ENV === "production" &&
    (!origin.startsWith("https://") ||
      /room_(demo|test|load)$/.test(
        new URL(process.env.DATABASE_URL).pathname,
      ) ||
      process.env.DEMO_MODE === "true"))
)
  throw Error("Invalid environment");
@Controller()
class Api {
  @Get("health/live") live() {
    return { ok: true };
  }
  @Get("health/ready") async ready() {
    await db.$queryRaw`select id from city limit 1`;
    return {
      ok: true,
      demo,
      test: process.env.DATABASE_URL?.endsWith("/room_test"),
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
      const data = await r.schema.parseAsync(write ? req.body : req.query);
      const token = createHash("sha256")
        .update(
          req.headers.cookie?.match(/(?:^|; *)rm=([a-f0-9]{64})/)?.[1] || "",
        )
        .digest("hex");
      const execute = async () => {
        const u = await first(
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
        const value = await r.run(data, u || {}, req, res);
        if (write) await activity(path, u || {}, value);
        return value;
      };
      const result = write ? await atomic(execute) : await execute();
      if (path === "POST account/delete")
        void collectDeleted().catch(() =>
          console.error("Media cleanup pending"),
        );
      if (!res.headersSent) res.status(200).send(result ?? { ok: true });
    } catch (e: any) {
      const status =
        e instanceof HttpException
          ? e.getStatus()
          : e instanceof z.ZodError
            ? 400
            : 500;
      if (status === 500)
        console.error(res.locals.id, e.code, e.meta?.code, e.name);
      res.status(status).json({
        code: status,
        message:
          status === 400
            ? "Проверьте поля " +
              e.issues?.map((x: any) => x.path.join(".")).join(", ")
            : status === 500
              ? "Ошибка сервера"
              : e.message,
        requestId: res.locals.id,
      });
    }
  }
}

@Module({ controllers: [Api] })
class App {}
async function start() {
  const app = await NestFactory.create<
    import("@nestjs/platform-express").NestExpressApplication
  >(App, { logger: ["error"] });
  app.setGlobalPrefix("api/v1");
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.locals.id = randomUUID();
    const t = Date.now();
    res.set("Cache-Control", "private, no-store");
    res.on("finish", () =>
      console.log(
        JSON.stringify({
          id: res.locals.id,
          path: req.path,
          status: res.statusCode,
          ms: Date.now() - t,
        }),
      ),
    );
    next();
  });
  const limiter = (limit: number) =>
    rateLimit({
      limit,
      windowMs: 60000,
      message: { code: 429, message: "Слишком часто. Повторите через минуту" },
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
  app.useBodyParser("json", { limit: "8mb" });
  if (process.env.APP_ENV !== "production") {
    const doc = new DocumentBuilder()
      .setTitle("ROOMMATE")
      .setVersion("1")
      .addCookieAuth("rm")
      .build();
    const paths: any = {};
    for (const [key, r] of routes) {
      const [method, p] = key.split(" "),
        schema = z.toJSONSchema(r.schema, {
          io: "input",
          unrepresentable: "any",
        }) as any;
      const op: any = {
        tags: [p.split("/")[0]],
        summary: r.access,
        security: r.access === "public" ? [] : [{ cookie: [] }],
        parameters:
          method === "POST"
            ? [
                {
                  in: "header",
                  name: "X-Roommate",
                  required: true,
                  schema: { type: "string", enum: ["1"] },
                },
              ]
            : [],
        responses: {
          200: { description: "OK" },
          400: { description: "Validation" },
          401: { description: "Login" },
          403: { description: "Forbidden" },
          409: { description: "Conflict" },
          404: { description: "Not found" },
          429: { description: "Rate limited" },
        },
      };
      if (method === "POST")
        op.requestBody = { content: { "application/json": { schema } } };
      else
        op.parameters = Object.entries(schema.properties || {}).map(
          ([name, schema]) => ({ name, in: "query", schema }),
        );
      (paths["/api/v1/" + p] ??= {})[method.toLowerCase()] = op;
    }
    SwaggerModule.setup("api/docs", app, { ...doc, paths });
  }
  setInterval(
    () =>
      void collectDeleted().catch(() => console.error("Media cleanup pending")),
    300000,
  ).unref();
  const tick = () =>
    void maintain().catch(() => console.error("Maintenance pending"));
  tick();
  setInterval(tick, 60000).unref();
  app.enableShutdownHooks();
  // Keep the upstream socket alive beyond the proxy's idle reuse window.
  app.getHttpServer().keepAliveTimeout = 65000;
  await app.listen(
    4000,
    process.env.CONTAINER === "true" ? "0.0.0.0" : "127.0.0.1",
  );
}
start();
