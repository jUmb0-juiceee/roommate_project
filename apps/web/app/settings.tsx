import {Act,List,Form,Data,useAction,useData} from './ui'
export function Settings(){
 const q=useData('preferences'),send=useAction()
 return <><article><h2>Уведомления</h2>
 {q.data&&<form key={q.data.muted.join(',')} onSubmit={e=>{e.preventDefault();send('preferences',{muted:new FormData(e.currentTarget).getAll('muted')})}}>Отключить уведомления
 {['Сообщения','Поиски','Интересы','Группа','Заявки'].map(m=><label key={m}><input type="checkbox" name="muted" defaultChecked={q.data?.muted.includes(m)} value={m}/> {m}</label>)}<button>Сохранить настройки</button></form>}
 </article>
 <details><summary>Пароль и сеансы</summary><div className="stack"><Form path="auth/password" title="Изменить пароль и выйти на других устройствах" fields={[[ 'current','Текущий пароль','password'],['password','Новый пароль от 12 символов','password']]}/>
 <List path="sessions" render={s=><>Вход · {new Date(s.created).toLocaleString('ru')}{s.current_session?' · этот сеанс':<Act path="sessions/revoke" data={{id:s.id}}>Завершить сеанс</Act>}</>}/></div></details>
 <details><summary>Обратная связь</summary><div className="stack"><Form path="feedback" fields={[[ 'body','Сообщение местной поддержке','textarea']]} title="Отправить обращение"/><List path="feedback" render={f=><><p>{f.body}</p><p>{f.response||'Ожидает ответа'}</p></>}/></div></details></>
}
export function Agreement({me,g}:Data){
 const {data:a}=useData('agreement',true)
 if(!a)return null
 return <details><summary>Совместный быт · одобрили {a.approvals.length} из {g.members.length}</summary><div className="stack">
 <small>Черновик для обсуждения. Не договор и не электронная подпись.</small>
 <p>{a.body}</p>
 {a.version>0&&!a.approvals.includes(me.id)&&<Act path="agreement/approve" data={{version:a.version}}>Одобрить версию {a.version}</Act>}
 <Form key={a.version} path="agreement" extra={{version:a.version}} fields={[[ 'body','Уборка, гости, тишина, расходы','textarea']]} value={{body:a.body||'Уборка — \nГости — \nТишина — \nРасходы — '}} title="Сохранить новую версию"/>
 </div></details>
}
