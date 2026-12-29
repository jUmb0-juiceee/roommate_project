import {route,id,page,byId,empty} from './routes'
import {z} from 'zod'
import {one,query,check,first,sql,notify} from './db'
import {chat,allowed,active} from './people'
import {leave,stopRequests} from './groups'
route('POST reports',z.strictObject({kind:z.enum(['Анкета','Объявление','Сообщение']),target:z.union([id,z.number().int().positive()]),reason:z.enum(['Спам','Мошенничество','Поведение','Недостоверность','Другое']),comment:z.string().max(500).optional()}),async(d,u)=>{
 let context:string
 if(d.kind==='Сообщение'){
 check(typeof d.target==='number')
 const m=await one(sql`select cid,body,uid from message where id=${d.target}`);await chat(u.id,m.cid);check(m.uid!==u.id);context=m.uid+' · '+m.body
 }else{
 check(typeof d.target==='string')
 if(d.kind==='Анкета'){await active(u.id);await allowed(u.id,d.target);const p=await active(d.target);context=p.name+' '+(p.bio||'')}
 else context=(await one(sql`select title from listing where id=${d.target} and owner<>${u.id} and state='Опубликовано' and expires>now()`)).title
 }
 await query(sql`insert into report(uid,target,kind,reason,context) values(${u.id},${String(d.target)},${d.kind},${d.reason+' '+(d.comment||'')},${context})`)
 await notify([u.id],'Жалоба принята','/notifications')
})
