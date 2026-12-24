import test from 'node:test'
import assert from 'node:assert/strict'
import {isoWeek,weeksInYear,scheduleInPeriod,weekCounts} from '../src/lib/ppmWeekCalendar.js'
test('week 25 is stable and has a seven-day date range',()=>{
 assert.deepEqual(isoWeek('2027-06-21'),{year:2027,week:25,label:'W25'})
 assert.deepEqual(weeksInYear(2027)[24],{week:25,label:'W25',start:'2027-06-21',end:'2027-06-27'})
})
test('53-week year retains its final week across calendar-year boundary',()=>{
 assert.equal(weeksInYear(2026).length,53)
 assert.equal(weeksInYear(2027).length,52)
 assert.deepEqual(isoWeek('2027-01-01'),{year:2026,week:53,label:'W53'})
 assert.equal(scheduleInPeriod('2027-01-01',2026,'week',53),true)
 assert.equal(scheduleInPeriod('2027-01-01',2027,'week'),false)
 assert.equal(scheduleInPeriod('2027-01-01',2027,'month',1),true)
})
test('weekly and monthly filters count each valid scheduled date only once',()=>{
 const rows=[{due_date:'2027-06-21'},{due_date:'2027-06-27'},{due_date:'2027-06-28'},{due_date:'2027-02-30'},{due_date:null}]
 assert.equal(weekCounts(rows,2027).get(25),2)
 assert.equal(weekCounts(rows,2027).get(26),1)
 assert.equal(rows.filter(j=>scheduleInPeriod(j.due_date,2027,'week',25)).length,2)
 assert.equal(isoWeek('2027-02-30'),null)
 assert.equal(rows.filter(j=>scheduleInPeriod(j.due_date,2027,'month',6)).length,3)
})
