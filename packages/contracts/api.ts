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
import { profile } from "./index";
const name = z.string(),
  timestamp = z.iso.datetime(),
  uid = z.uuid(),
  n = z.int(),
  flag = z.boolean();
const success = z.strictObject({ ok: z.literal(true) });
const person = z.object({ id: uid, name });
const searchList = z.array(
  z.object({
    id: uid,
    name,
    enabled: flag,
    filters: z.record(name, z.unknown()),
  }),
);
const listing = z.object({
  id: uid,
  title: name,
  city: name,
  district: name,
  kind: name,
  rent: n,
  capacity: n,
  available: name,
  photos: z.array(uid),
  updated: timestamp,
  revision: n,
  state: name,
  live: flag,
  mine: flag,
});
const listings = z.array(listing);
const members = z.array(person.extend({ leaves_on: name.nullable() }));
const team = z.object({
  id: uid,
  leader: uid,
  living: flag,
  epoch: n,
  revision: n,
  members,
  pending: z.array(person.extend({ ready: flag, expires: timestamp })),
  conflict: flag,
  sizes: z.array(name),
  districts: z.array(name),
  budget: n,
  uncertain: flag,
});
const invitations = z.object({
  invites: z.array(
    z.object({ gid: uid, expires: timestamp, conflict: flag, budget: n }),
  ),
});
const notice = z.strictObject({
  id: n,
  body: name,
  path: name,
  seen: flag,
  created: timestamp,
});
const application = z.object({
  id: uid,
  uid,
  gid: uid.nullable(),
  state: name,
  version: n,
  owner: uid,
  title: name,
  live: flag,
  count: n,
  approved: n,
  done: flag,
  actions: z.array(name),
  events: z.array(z.object({ id: n, body: name, created: timestamp })),
});
const workItem = z.object({
  id: uid,
  author: uid,
  title: name,
  body: name,
  kind: name,
  owner: uid.nullable(),
  amount: n,
  shares: z.array(n).nullable(),
  participants: z.array(uid),
  state: name,
  version: n,
  created: timestamp,
});
const profileResponse = profile
  .partial()
  .extend({ name, state: name, resumeOn: z.iso.date().optional() });
export type SessionProfile = z.output<typeof profileResponse>;
export type GroupResponse =
  z.output<typeof team> | z.output<typeof invitations>;
export type ViewingResponse = z.output<typeof application>;
export const responseSchemas = {
  "GET profile": profileResponse,
  "POST profile": success,
  "POST auth/logout": success,
  "GET groups": z.union([team, invitations]),
  "GET people": z.array(
    person.extend({
      city: name,
      districts: z.array(name),
      budget: n,
      score: n,
      breakdown: z.record(name, z.number()),
      saved: flag,
    }),
  ),
  "GET blocks": z.array(person),
  "GET notifications": z.array(notice),
  "POST notifications/read": success,
  "POST notifications/clear": success,
  "GET listings": listings,
  "GET my/listings": listings,
  "GET admin/listings": listings,
  "GET applications": z.array(application),
  "GET workspace": z.array(workItem),
  "GET saved": z.array(
    z.object({
      id: uid,
      uid,
      name,
      tracking: name,
      track_version: n,
      ext_version: n,
      lid: uid.nullable(),
      url: name.nullable(),
      private_note: name.nullable(),
    }),
  ),
  "GET searches": searchList,
  "GET people/searches": searchList,
  "GET conversations": z.array(
    z.object({
      id: uid,
      sync_rev: n,
      kind: name,
      closed: flag,
      pos: n,
      floor_id: n,
      archived: flag,
      muted: flag,
      pinned: flag,
      unread: n,
    }),
  ),
  "GET admin/users": z.array(
    person.extend({ role: me.shape.role, status: name, recent: n }),
  ),
  "GET activity": z.array(
    z.object({ id: n, action: name, created: timestamp }),
  ),
  "POST media/upload": z.strictObject({ id: uid }),
  "POST media/link": success,
  "GET admin/retention": z.object({
    daily: n,
    weekly: n,
    monthly: n,
    days: z.array(z.object({ d: n, eligible: n, returned: n })),
  }),
  "GET admin/stages": z.array(
    z.object({ stage: name, users: n, hours: z.number() }),
  ),
  "GET admin/analytics": z.array(
    z.object({ action: name, events: n, users: n }),
  ),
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
