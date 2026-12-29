import {query,one,first,sql,check,notify,Row} from './db'
import {match} from './matching'
import {route,byId,id,empty,page} from './routes'
import {z} from 'zod'
import {active,allowed,readers} from './people'
export async function stopRequests(condition:ReturnType<typeof sql>,reason:string){
 const rows=await query(sql`update request r set done=true,state='Остановлена',approvals='{}',version=version+1 from listing l where l.id=r.lid and not done and (${condition}) returning r.id,r.cid,r.participants,l.owner,r.submitted`)
 for(const r of rows){
 await query(sql`insert into event(rid,body) values(${r.id},${reason})`)
 if(r.cid)await query(sql`update chat set closed=true where id=${r.cid}`)
 await notify([...r.participants,...r.submitted?[r.owner]:[]],reason,'/applications')
 }
}
export async function roster(gid:string){return query(sql`select a.id,a.name,a.profile,m.joined from member m join account a on m.uid=a.id where gid=${gid} order by joined,a.id`)}
export async function membership(uid:string){return one(sql`select t.* from team t join member on gid=t.id where uid=${uid}`)}
export function summary(rows:Row[]){
 const ps=rows.map(x=>x.profile)
 const narrow=ps.map(p=>p.districts||[]).filter(ds=>ds.length)
 const districts=narrow.length?narrow.reduce((a:string[],b:string[])=>a.filter(d=>b.includes(d))):[]
 const sizes=['2','3'].filter(n=>ps.every(p=>p.size?.includes(n)))
 const conflict=ps.some((p,i)=>!p.budget||ps.slice(i+1).some(q=>!match(p,q)))||!sizes.some(n=>Number(n)>=rows.length)||!!narrow.length&&!districts.length&&ps.every(p=>p.districtRule==='Строго')
 return {conflict,sizes,districts,city:ps[0]?.city,budget:ps.reduce((s,p)=>s+(p.budget||0),0),uncertain:ps.some(p=>p.basis!=='Все расходы'),start:ps.map(p=>p.startdate).sort().at(-1),end:ps.map(p=>p.enddate).sort()[0],min:Math.max(...ps.map(p=>p.min)),max:Math.min(...ps.map(p=>p.max)),members:rows.map(({id,name})=>({id,name}))}
}
async function changed(gid:string){
 await query(sql`update team set revision=revision+1 where id=${gid}`)
 await stopRequests(sql`r.gid=${gid}`,'Состав группы изменился. Нужна новая заявка')
 const rows=await roster(gid)
 await notify(rows.map(x=>x.id),'Состав группы изменился','/group')
 if(rows.length===3||!rows.length)await query(sql`delete from invite where gid=${gid}`)
}
export async function leave(uid:string){
 const m=await first(sql`delete from member where uid=${uid} returning gid`)
 if(!m)return
 const g=m.gid
 await query(sql`delete from reader where uid=${uid} and (cid=${g} or cid in(select cid from request where gid=${g}))`)
 await query(sql`delete from vote where uid=${uid} and sid in(select id from saved where gid=${g})`)
 const rows=await roster(g)
 if(!rows.length)await query(sql`update chat set closed=true where id=${g}`)
 if(await first(sql`select from team where id=${g} and leader=${uid}`)){
 await query(sql`update team set leader=${rows[0]?.id||null} where id=${g}`)
 await query(sql`delete from invite where gid=${g}`)
 }
 await changed(g)
}
export async function stopForBlock(a:string,b:string){
 const shared=await first(sql`select gid from member where uid=${a} and gid in(select gid from member where uid=${b})`)
 if(shared)await leave(a)
 await query(sql`delete from invite where (uid=${a} and gid in(select gid from member where uid=${b})) or (uid=${b} and gid in(select gid from member where uid=${a}))`)
 await stopRequests(sql`(l.owner=${a} and ${b}=any(r.participants)) or (l.owner=${b} and ${a}=any(r.participants))`,'Контакт недоступен')
}
