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
