import { z } from "zod";
import type { Request, Response } from "express";
export type SessionUser = {
  id: string;
  name: string;
  state: string;
  role: "user" | "moderator" | "admin";
  token: string;
};
export type Viewer =
  | SessionUser
  | { id?: never; name?: never; state?: never; role?: never; token?: never };
type Access = "public" | "user" | "staff" | "admin";
type Handler = (u: Viewer, req: Request, res: Response) => Promise<unknown>;
export const routes = new Map<
  string,
  {
    schema: z.ZodType;
    prepare: (input: unknown) => Promise<Handler>;
    access: Access;
  }
>();
type Context<A extends Access> = "public" extends A ? Viewer : SessionUser;
function hasContext<A extends Access>(u: Viewer, access?: A): u is Context<A> {
  return access === "public" || !!u.id;
}
export function route<T extends z.ZodType, A extends Access = "user">(
  path: string,
  schema: T,
  run: (
    data: z.output<T>,
    u: Context<A>,
    req: Request,
    res: Response,
  ) => Promise<unknown>,
  access?: A,
) {
  if (routes.has(path)) throw Error("Duplicate route " + path);
  routes.set(path, {
    schema,
    access: access ?? "user",
    async prepare(input) {
      const data = await schema.parseAsync(input);
      return (u, req, res) => {
        if (!hasContext<A>(u, access)) throw Error("Missing session");
        return run(data, u, req, res);
      };
    },
  });
}
export const empty = z.strictObject({});
export const id = z.string().uuid();
export const byId = z.strictObject({ id });
export const page = z.coerce.number().int().min(0).max(10000).default(0);
export const demo =
  process.env.DEMO_MODE === "true" && process.env.APP_ENV === "development";
