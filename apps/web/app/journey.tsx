import {Form,Data,Act,List} from './ui'
import {Block} from './people'
export function Apply({l,group}:Data){
 return <details><summary>Подать заявку</summary><Form path="applications" extra={{id:l.id,revision:l.revision,group}} title={group?'На согласование группы':'Отправить заявку'} next="/applications" fields={[[ 'date','Желаемый въезд','date'],['intro','Кто будет жить','text'],['body','Сообщение','textarea'],['slots','Удобное время просмотра','text']]}/></details>
}
export function Journey(props:Data){return <h1>Заявки и просмотры</h1>}
