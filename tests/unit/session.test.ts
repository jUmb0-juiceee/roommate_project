import { it, expect } from "vitest";
import { sessionHash } from "../../apps/api/operations";

const hash = (cookie: string) => sessionHash({ headers: { cookie } });
const sid = "rm=" + "a".repeat(64);
it("allows a single session cookie", () => {
  expect(hash("key=value; " + sid + "; another=0")).toEqual(hash(sid));
  expect(hash(sid)).not.toEqual(hash(""));
});
it.each([sid + "a", sid + "!", sid + "; " + sid, "rm=; " + sid])(
  "rejects ambiguous session %#",
  (cookie) => {
    expect(hash(cookie) === hash("")).toBe(true);
  },
);
