import { z } from "zod";
import type { Request, Response } from "express";
import type { Row } from "./db";
export const routes = new Map<
  string,
  {
    schema: z.ZodType;
    run: (data: any, u: Row, req: Request, res: Response) => Promise<unknown>;
    access: string;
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
  access = "user",
) {
  routes.set(path, { schema, run, access });
}
export const empty = z.strictObject({});
export const id = z.string().uuid();
export const byId = z.strictObject({ id });
export const page = z.coerce.number().int().min(0).max(10000).default(0);
export const demo =
  process.env.DEMO_MODE === "true" && process.env.APP_ENV === "development";
