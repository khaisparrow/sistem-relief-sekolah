import { expect, test } from 'vitest';
import { clock, prepareAssignments, suggest } from '../shared/domain';
import type { Context } from '../shared/model';

test('75 teachers and 15 absences produce a conflict-free group without mutating the timetable',()=>{
  const teachers=Array.from({length:75},(_,i)=>({id:`T${i}`,name:`Cikgu Contoh ${i.toString().padStart(2,'0')}`}));
  const lessons=teachers.flatMap((t,i)=>[1,2,3,4,5].flatMap(day=>Array.from({length:6},(_,j)=>{const period=j*2+i%2+1,start=450+(period-1)*30;return {id:`${t.id}-H${day}-W${period}`,teacherId:t.id,day,period,start,end:start+30,subject:'ASK',classLabel:`Kelas ${i}`,room:'',blockId:'',page:''};})));
  const context:Context={date:'2026-12-28',schoolName:'Contoh',schoolRevision:1,dayRevision:0,schedule:{id:'s1',label:'Contoh',effectiveOn:'2026-12-28'},latestSchedule:null,teachers,lessons,assignments:[],absences:teachers.slice(0,15).map(t=>({id:'A'+t.id,date:'2026-12-28',teacherId:t.id,teacherName:t.name,start:0,end:1439,reason:'MC',status:'AKTIF',createdBy:'admin@example.test'}))};
  const before=JSON.stringify(context),start=performance.now(),proposal=suggest(context),elapsed=performance.now()-start;
  expect(proposal.choices).toHaveLength(90);expect(proposal.unavailable).toHaveLength(0);
  expect(prepareAssignments(context,proposal.choices,'admin@example.test')).toHaveLength(90);
  expect(JSON.stringify(context)).toBe(before);
  expect(clock(lessons[0].start)).toBe('07:30');
  console.log(`75 teachers / 2,250 lessons / 15 absences / 90 proposals: ${elapsed.toFixed(1)} ms local calculation (not cloud/network latency).`);
});
