import { z } from "zod";
import type { Request, Response } from "express";
import type { Row } from "./db";
type Access = "public" | "user" | "staff" | "admin";
type Handler = (u: Row, req: Request, res: Response) => Promise<unknown>;
export const routes = new Map<
  string,
  {
    schema: z.ZodType;
    prepare: (input: unknown) => Promise<Handler>;
    access: Access;
  }
>();
export function route<T extends z.ZodType>(
  path: string,
  schema: T,
  run: (
    data: z.output<T>,
    u: Row,
    req: Request,
    res: Response,
  ) => Promise<unknown>,
  access: Access = "user",
) {
  if (routes.has(path)) throw Error("Duplicate route " + path);
  routes.set(path, {
    schema,
    access,
    async prepare(input) {
      const data = await schema.parseAsync(input);
      return (u, req, res) => run(data, u, req, res);
    },
  });
}
export const empty = z.strictObject({});
export const id = z.string().uuid();
export const byId = z.strictObject({ id });
export const page = z.coerce.number().int().min(0).max(10000).default(0);
export const demo =
  process.env.DEMO_MODE === "true" && process.env.APP_ENV === "development";
