import {
  BeforeApplicationShutdown,
  OnApplicationBootstrap,
} from "@nestjs/common";
import type { Response } from "express";
import { query, check, sql } from "./db";
import { chat, permitted } from "./contact";
import { route, byId } from "./routes";
type Watch = {
  cid: string;
  uid: string;
  token: string;
  res: Response;
  signature?: string;
  last: number;
};
class Streams implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private watchers = new Set<Watch>();
  private timer?: ReturnType<typeof setInterval>;
  private refreshing = false;
  private refreshes = 0;
  private failures = 0;
  private signals = 0;
  metrics() {
    return {
      active: this.watchers.size,
      refreshes: this.refreshes,
      failures: this.failures,
      signals: this.signals,
    };
  }
  private closed = false;
  subscribe(w: Watch) {
    check(
      !this.closed &&
        this.watchers.size < 512 &&
        [...this.watchers].filter((v) => v.uid === w.uid).length < 5,
      "Слишком много подключений",
      429,
    );
    if (w.res.destroyed) return;
    w.res.set({
      "Content-Type": "text/event-stream",
      "X-Accel-Buffering": "no",
      "Cache-Control": "no-store, no-transform",
    });
    this.watchers.add(w);
    w.res.once("close", () => this.watchers.delete(w));
    w.res.write(": connected\n\n");
  }
  private async refresh() {
    if (this.refreshing || !this.watchers.size) return;
    this.refreshing = true;
    this.refreshes++;
    const list = [...this.watchers];
    try {
      // One statement validates each session and reader in the same snapshot as its cursor.
      const active = await query<{
        idx: number;
        signature: string;
      }>(sql`select w.idx::int, json_build_array(c.sync_rev,c.closed,r.floor_id,r.bookmark,r.archived,r.muted,r.pinned,
 (select max(pos) from reader where cid=c.id and uid<>w.uid))::text signature
 from unnest(${list.map((w) => w.cid)}::text[],${list.map((w) => w.uid)}::text[],${list.map((w) => w.token)}::text[]) with ordinality w(cid,uid,token,idx)
 join session s on s.token=w.token and s.uid=w.uid and s.expires>now()
 join account a on a.id=w.uid and a.status='active'
 join chat c on c.id=w.cid
 join reader r on r.uid=w.uid and r.cid=w.cid
 where ${permitted(sql`w.uid`)}`);
      const signatures = new Map(active.map((x) => [x.idx, x.signature]));
      list.forEach((w, i) => {
        if (!this.watchers.has(w)) return;
        const signature = signatures.get(i + 1);
        if (!signature) {
          w.res.end("data: revoked\n\n");
          this.watchers.delete(w);
          return;
        }
        const changed = w.signature !== signature;
        if (changed || Date.now() - w.last > 12000) {
          if (!w.res.write(changed ? "data: sync\n\n" : ": heartbeat\n\n"))
            w.res.end();
          if (changed) this.signals++;
          w.last = Date.now();
          w.signature = signature;
        }
      });
    } catch {
      this.failures++;
      for (const w of list) w.res.end();
      console.error(JSON.stringify({ event: "stream_refresh_failed" }));
    } finally {
      this.refreshing = false;
    }
  }
  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.refresh(), 1200);
    this.timer.unref();
  }
  beforeApplicationShutdown() {
    this.closed = true;
    clearInterval(this.timer);
    for (const w of this.watchers) w.res.end();
    this.watchers.clear();
  }
}
export const streams = new Streams();
route("GET messages/stream", byId, async ({ id }, u, req, res) => {
  await chat(u.id, id);
  streams.subscribe({
    cid: id,
    uid: u.id,
    token: u.token,
    res,
    last: Date.now(),
  });
});
