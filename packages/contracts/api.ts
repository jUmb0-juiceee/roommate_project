import { z } from "zod";
const cents = z.number().int();
export const balanceResponse = z.object({
  summary: z.array(
    z.object({
      uid: z.uuid(),
      paid: cents,
      share: cents,
      net: cents,
      settled: cents,
    }),
  ),
  transfers: z.array(
    z.object({ from: z.uuid(), to: z.uuid(), amount: cents.positive() }),
  ),
});
export type Balance = z.output<typeof balanceResponse>;
export const apiFailure = z.object({
  code: z.number().int(),
  message: z.string(),
  requestId: z.string().optional(),
  kind: z.string().optional(),
});
export const repaymentInput = z.strictObject({
  period: z.uuid(),
  recipient: z.uuid(),
  amount: cents.positive().max(1e9),
  nonce: z.uuid(),
});
export type RepaymentInput = z.input<typeof repaymentInput>;

import { privacyResponse, funnelResponse } from "./analytics";
export const cursor = z.coerce.number().int().nonnegative();
export const messageQuery = z.strictObject({
  id: z.string().uuid(),
  after: cursor.optional(),
  before: cursor.optional(),
  since: cursor.optional(),
  lowest: cursor.optional(),
});
const me = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  state: z.string(),
  role: z.enum(["admin", "moderator", "user"]),
  unread: z.int().nonnegative(),
  messages: z.int().nonnegative(),
});
export const responseSchemas = {
  "GET session": z.union([me, z.strictObject({ guest: z.literal(true) })]),
  "GET auth/me": me,
  "GET preferences": z.strictObject({ muted: z.array(z.string()) }),
  "GET sessions": z.array(
    z.strictObject({
      id: z.uuid(),
      created: z.iso.datetime(),
      expires: z.iso.datetime(),
      current_session: z.boolean(),
    }),
  ),
  "POST sessions/revoke": z.strictObject({ id: z.uuid() }),
  "GET admin/product-funnel": funnelResponse,
  "GET privacy/analytics": privacyResponse,
  "POST privacy/analytics": privacyResponse,
  "GET balance": balanceResponse,
  "POST repayment": z.object({ id: z.uuid() }),
  "POST auth/login": z.object({ id: z.uuid() }),
  "POST auth/register": z.object({ id: z.uuid() }),
  "GET periods": z.array(
    z.object({
      id: z.uuid(),
      gid: z.uuid(),
      started: z.iso.datetime(),
      ended: z.iso.datetime().nullable(),
      epoch: z.number().int(),
      members: z.array(
        z.object({ id: z.uuid(), name: z.string(), unavailable: z.boolean() }),
      ),
    }),
  ),
  "GET messages": z.object({
    chat: z.looseObject({
      id: z.uuid(),
      floor_id: z.number().int(),
      sync_rev: z.number().int(),
      closed: z.boolean(),
    }),
    revision: z.number().int(),
    rows: z.array(
      z.looseObject({
        id: z.number().int(),
        body: z.string(),
        quote: z.string().nullable(),
        reactions: z
          .array(z.strictObject({ icon: z.string(), mine: z.boolean() }))
          .nullable(),
        attachment: z.string().nullable(),
        edited: z.iso.datetime().nullable(),
        uid: z.uuid(),
        name: z.string(),
        created: z.iso.datetime(),
        removed: z.boolean(),
        sync_rev: z.number().int(),
      }),
    ),
  }),
};
