import { it, expect, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { failure } from "../../apps/api/operations";
import { ExpressAdapter } from "@nestjs/platform-express";
import type { Express } from "express";
import { createServer } from "node:http";
import { once } from "node:events";

it("maps exhausted SQL serialization retries to temporary and preserves unexpected errors", async () => {
  const app: Express = new ExpressAdapter().getInstance();
  app.get("/:code", (req, res) =>
    failure(
      new Prisma.PrismaClientKnownRequestError("db details", {
        clientVersion: "test",
        code: "P2010",
        meta: { code: req.params.code },
      }),
      res,
    ),
  );
  const server = createServer(app);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("listen");
    for (const [code, status] of [
      ["40001", 503],
      ["40P01", 503],
      ["42703", 500],
    ]) {
      const r = await fetch("http://127.0.0.1:" + address.port + "/" + code);
      expect(r.status).toBe(status);
      expect(await r.text()).not.toContain("db details");
    }
  } finally {
    server.close();
    log.mockRestore();
  }
});
