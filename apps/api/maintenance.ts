import { generate } from "./routines";
import { atomic, query, sql, notify, one } from "./db";
import { stopRequests } from "./groups";
export function maintain() {
  return atomic(async () => {
    const lock = await one<{ acquired: boolean }>(
      sql`select pg_try_advisory_xact_lock(760006) acquired`,
    );
    if (!lock.acquired) return false;
    await query(sql`delete from request_bucket where expires<=now()`);
    await query(sql`delete from session where expires<=now()`);
    await query(
      sql`update account set state='Активна',resume_on=null,seen=now() where resume_on<=current_date and state='Пауза' and status='active'`,
    );
    await query(sql`delete from invite where expires<=now()`);
    await generate();
    const plans = await query(
      sql`update saved set reminded=true where id in(select id from saved where not reminded and deadline<=current_date order by deadline limit 100) returning gid,uid,responsible`,
    );
    for (const p of plans)
      await notify(
        p.gid
          ? (
              await query(
                sql`select uid from member where gid=${p.gid} and (${p.responsible}::text is null or uid=${p.responsible})`,
              )
            ).map((m) => m.uid)
          : [p.uid],
        "Срок по варианту жилья",
        p.gid ? "/group" : "/housing",
      );
    const tasks = await query(
      sql`update work_item w set reminded=true from team t,module f where t.id=w.gid and t.epoch=w.epoch and f.name=w.kind and f.enabled and w.kind not in ('Расходы','Инвентарь') and not w.reminded and w.state in ('Открыто','В работе') and w.due=current_date returning w.owner,w.participants`,
    );
    for (const t of tasks)
      await notify(
        t.owner ? [t.owner] : t.participants,
        "Сегодня срок в плане группы",
        "/group",
      );
    const due = await query(
      sql`update meeting m set reminded=true from chat c where m.cid=c.id and not c.closed and not m.reminded and m.state='Подтверждено' and m.slot between now() and now()+interval '1 hour' and exists(select from module where name='Знакомство' and enabled) and not exists(select from barriers where src=c.a and dst=c.b) returning c.a,c.b,m.cid`,
    );
    for (const m of due)
      await notify(
        [m.a, m.b],
        "Знакомство в ближайший час",
        "/messages?id=" + m.cid,
      );
    await stopRequests(
      sql`l.expires<=now() and r.state not in ('Просмотр подтверждён','Посмотрели')`,
      "Истёк срок объявления",
    );
    const visits = await query(
      sql`update request r set alerted=true from listing l where l.id=r.lid and r.state='Просмотр подтверждён' and not r.done and not r.alerted and r.slot between now() and now()+interval '1 hour' returning r.id,r.participants,l.owner`,
    );
    for (const r of visits)
      await notify(
        [...r.participants, r.owner],
        "Просмотр в ближайший час",
        "/applications?id=" + r.id,
      );
    const expired = await query(
      sql`update request r set state='Обсуждение',proposals='{}',preferences='{}',slot=null,proposer=null,approvals='{}',version=version+1 from listing l where l.id=r.lid and r.state='Предложено время' and not done and slot<=now() returning r.id,r.participants,l.owner`,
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
    return true;
  });
}
