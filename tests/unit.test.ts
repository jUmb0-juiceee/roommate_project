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
