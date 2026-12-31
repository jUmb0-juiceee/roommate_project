import { query, check, first, one, sql } from "./db";
export async function active(uid: string) {
  return (
    await one(
      sql`select profile from account where id=${uid} and state='Активна' and status='active'`,
    )
  ).profile;
}
export async function allowed(a: string, b: string) {
  check(
    a !== b &&
      !(await first(sql`select 1 from barriers where src=${a} and dst=${b}`)),
    "Контакт недоступен",
    403,
  );
}
export async function readers(cid: string, ids: string[]) {
  for (const uid of ids)
    await query(
      sql`insert into reader(cid,uid,floor_id) values(${cid},${uid},coalesce((select max(id) from message where cid=${cid}),0)) on conflict do nothing`,
    );
}
export async function closePair(a: string, b: string) {
  await query(
    sql`delete from invite i using team t where t.id=i.gid and ((i.uid=${a} and t.leader=${b}) or (i.uid=${b} and t.leader=${a}))`,
  );
  await query(
    sql`update chat set closed=true where a=least(${a},${b}) and b=greatest(${a},${b})`,
  );
  await query(
    sql`delete from interest where src in (${a},${b}) and dst in (${a},${b})`,
  );
}
export const permitted = (uid: string | ReturnType<typeof sql>) =>
  sql`not exists(select from reader other join barriers b on b.dst=other.uid and b.src=${uid} where other.cid=c.id)`;
export const chats = (uid: string) =>
  sql`select c.id,c.sync_rev,kind,closed,a,b,r.pos,r.floor_id,r.archived,r.muted,r.pinned,(select name from account where id=case when a=${uid} then b else a end) name from chat c join reader r on c.id=r.cid where r.uid=${uid} and ${permitted(uid)}`;
export async function chat(uid: string, cid: string) {
  return one(sql`${chats(uid)} and c.id=${cid}`);
}
