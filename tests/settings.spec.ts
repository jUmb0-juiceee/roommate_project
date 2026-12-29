import {test,expect} from './fixture'
import {ok,post,password,user} from './helpers'
test('settings, support and session invalidation',async({browser,page:a})=>{
 const email=crypto.randomUUID()+'@user.test',b=await browser.newPage(),c=await browser.newPage()
 await ok(a.request,'auth/register',{email,password,name:'Марк',terms:'on',adult:'on'})
 await ok(b.request,'auth/login',{email,password})
 await user(c,'Антон',{},'admin')
 expect((await (await b.request.get('/api/v1/sessions')).json())).toHaveLength(2)
 expect((await post(a.request,'auth/password',{current:password+'x',password})).status()).toBe(403)
 await ok(a.request,'auth/password',{current:password,password:password+'x'})
 expect((await b.request.get('/api/v1/auth/me')).status()).toBe(401)
 await ok(a.request,'preferences',{muted:['Поиски','Группа']})
 expect((await (await a.request.get('/api/v1/preferences')).json()).muted).toHaveLength(2)
 const f=await ok(a.request,'feedback',{body:'Подскажите, как изменить пароль?'})
 await ok(c.request,'admin/feedback',{id:f.id,body:'В настройках'})
 expect((await (await a.request.get('/api/v1/feedback')).json())[0].response).toBe('В настройках')
})
