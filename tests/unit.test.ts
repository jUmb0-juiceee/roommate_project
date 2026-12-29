import {test,expect} from 'vitest'
import {match} from '../apps/api/matching'
const a={city:'СПб',size:'2',budget:30000,startdate:'2027-01-01',enddate:'2027-01-01',min:6,max:6,districts:['Центр'],districtRule:'Строго'}
test('symmetric weighted partial preferences',()=>{
 const b={...a,budget:15000}
 expect(match(a,b)).toEqual(match(b,a))
 expect(match(a,b)?.score).toBe(82)
 expect(match({...a,districts:[]},b)?.score).toBe(71)
 expect(match(a,{})).toBeNull()
})
test('strict exclusions',()=>{
 for(const delta of [{size:'3'},{districts:['Север']},{startdate:'2027-01-02'},{pet:'Да'},{smoke:'Да'}])expect(match({...a,pets:'Нельзя',smoking:'Нельзя'},{...a,pet:'Нет',smoke:'Нет',...delta})).toBeNull()
})
import {cost} from '../apps/api/cost'
test('cost per bed, percentage, cents, budgets, missing fees',()=>{
 const l={kind:'Место',capacity:3,rent:10001,details:{regular:1,once:0,fee:'Процент',amount:10,utilities:'Отдельно',utility:100,deposit:0}}
 const c=cost(l,3,[{budget:9000}])
 expect(c.monthly).toBe(3010400)
 expect(c.commission).toBe(300030)
 expect(c.shares.reduce((a,b)=>a+b)).toBe(c.monthly)
 expect(c.fit).toBe('Выше бюджета')
 expect(cost({...l,kind:'Квартира',details:{...l.details,utilities:'Неизвестно'}},2).monthlyUnknown).toBe(true)
 expect(()=>cost(l,4)).toThrow()
})
