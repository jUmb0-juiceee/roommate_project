import { atomic, query, sql, notify } from "./db";
import { stopRequests } from "./groups";
export function maintain() {
  return atomic(async () => {
    await query(sql`delete from invite where expires<=now()`);
    await query(sql`delete from session where expires<=now()`);
    await stopRequests(
      sql`l.expires<=now() and r.state not in ('Просмотр подтверждён','Посмотрели')`,
      "Истёк срок объявления",
    );
    const expired = await query(
      sql`update request r set state='Обсуждение',slot=null,proposer=null,approvals='{}',version=version+1 from listing l where l.id=r.lid and r.state='Предложено время' and not done and slot<=now() returning r.id,r.participants,l.owner`,
    );
    for (const r of expired) {
      const reason = "Предложение времени истекло. Выберите новый слот";
      await query(sql`insert into event(rid,body) values(${r.id},${reason})`);
      await notify(
        [...r.participants, r.owner],
        reason,
        "/applications?id=" + r.id,
      );
    }
    await query(
      sql`with due as (insert into renewal select id,expires from listing where state='Опубликовано' and expires between now() and now()+interval '3 days' on conflict do nothing returning lid) insert into notice(uid,body,path) select owner,'Скоро истекает публикация · '||title,'/listings' from listing join due on lid=id`,
    );
  });
}
