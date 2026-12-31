import { z } from "zod";
export const productNames = [
  "user_registered",
  "profile_completed",
  "interest_sent",
  "mutual_match_created",
  "message_sent",
  "group_created",
  "group_member_joined",
  "viewing_scheduled",
  "repayment_confirmed",
] as const;
export type ProductName = (typeof productNames)[number];
export const productEvent = z.strictObject({
  name: z.enum(productNames),
  version: z.literal(1),
  properties: z.strictObject({}),
});
export const funnelSteps = [
  "user_registered",
  "profile_completed",
  "interest_sent",
  "mutual_match_created",
  "message_sent",
] as const satisfies readonly ProductName[];
export const privacyInput = z.strictObject({ optOut: z.boolean() });
export const privacyResponse = z.strictObject({
  enabled: z.boolean(),
  optOut: z.boolean(),
});
export const funnelInput = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    days: z.coerce.number().int().min(1).max(90).default(30),
  })
  .refine(
    ({ from, to }) =>
      from <= to && Date.parse(to) - Date.parse(from) < 366 * 86400000,
  );
export const funnelResponse = z.strictObject({
  enabled: z.boolean(),
  environment: z.enum(["test", "demo", "development", "production"]),
  steps: z.array(
    z.strictObject({
      name: z.enum(funnelSteps),
      users: z.number().int().nonnegative(),
    }),
  ),
});
