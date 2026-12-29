import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {localDatabase} from '../scripts/local-db';
import {ReliefService} from '../worker/service';
import {ProfileService} from '../worker/profiles';
import {availability,candidateReasons,clock,today,weekday} from '../shared/domain';
import {context} from '../worker/db';
import type {Identity,ImportRequest,TeacherRole} from '../shared/model';
import {handle} from '../worker/index';

const admin:Identity={email:'admin@example.test',role:'admin',local:true},ajk:Identity={email:'ajk1@example.test',role:'coordinator',local:true};
let date=today();while([0,6].includes(weekday(date)))date=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);
const key=()=>crypto.randomUUID();
let local:Awaited<ReturnType<typeof localDatabase>>,morning:ReliefService,afternoon:ReliefService,profiles:ProfileService;
const people=[{sourceId:'O',name:'Guru Asal'},{sourceId:'N6',name:'Biasa Enam'},{sourceId:'N7',name:'Biasa Tujuh'},{sourceId:'G5',name:'GKMP Lima'},{sourceId:'K3',name:'Kaunselor Tiga'},{sourceId:'PK',name:'Penolong Kanan'},{sourceId:'F',name:'Guru Lapang'}];
const row=(t:typeof people[number],day:number,period:number,start=450+(period-1)*30)=>({guru_id:t.sourceId,nama_guru:t.name,hari_no:day,waktu:period,masa_mula:clock(start),masa_tamat:clock(start+30),subjek_label:'ASK',kelas_label:'2 CONTOH'});
const request=():ImportRequest=>({label:'Pagi',effectiveOn:today(),mapping:{},data:{teachers:people,rows:people.flatMap((t,i)=>[1,2,3,4,5].flatMap(day=>(i===0?[13,14]:Array.from({length:[0,6,7,5,3,2,1][i]},(_,j)=>j+1)).map(p=>row(t,day,p))))}});
beforeAll(async()=>{local=await localDatabase();morning=new ReliefService(local.db);afternoon=new ReliefService(local.db,undefined,'petang');profiles=new ProfileService(local.db);const p=request(),preview=await morning.previewImport(p);await morning.commitImport(p,preview.token,key(),admin);},30000);
afterAll(async()=>local.close());
describe.sequential('Sessions, original teaching limits and protected PK override',()=>{
 test('role profiles are admin-only and become effective on a date without changing older profiles',async()=>{
  const info=await profiles.list(today(),admin);for(const [name,role] of [['GKMP Lima','GKMP'],['Kaunselor Tiga','KAUNSELOR'],['Penolong Kanan','PK']] as [string,TeacherRole][]){const t=info.teachers.find(x=>x.name===name)!;await profiles.save({date:today(),teacherId:t.id,role,version:0,effectiveOn:null,key:key()},admin);}
  await expect(profiles.list(today(),ajk)).rejects.toMatchObject({status:403});
  const old=new Date(new Date(today()+'T12:00:00Z').getTime()-86400000).toISOString().slice(0,10);
  expect((await profiles.list(old,admin)).teachers.every(t=>t.role==='BIASA')).toBe(true);
  const t=(await profiles.list(today(),admin)).teachers.find(x=>x.name==='GKMP Lima')!;
  await expect(profiles.save({date:today(),teacherId:t.id,role:'BIASA',version:0,effectiveOn:null,key:key()},admin)).rejects.toMatchObject({status:409});
 });
 test('7/5/3 block original teaching load; PK never appears in automatic suggestions',async()=>{
  const d=await morning.day(date),original=d.teachers.find(t=>t.name==='Guru Asal')!;
  await morning.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:original.id,start:'00:00',end:'23:59',reason:'MC'}]},admin);
  const day=await morning.day(date),list=await morning.candidates(date,day.tasks[0].id);
  for(const name of ['Biasa Tujuh','GKMP Lima','Kaunselor Tiga','Penolong Kanan'])expect(list.candidates.find(t=>t.name===name)!.reasons.length).toBeGreaterThan(0);
  expect(list.candidates.find(t=>t.name==='Biasa Enam')!.reasons).toEqual([]);
  const pk=day.teachers.find(t=>t.name==='Penolong Kanan')!;
  expect((await morning.propose(date)).choices.every(c=>c.teacherId!==pk.id)).toBe(true);
 });
 test('ordinary teacher with six original periods may receive two relief periods; relief does not trigger seven-period block',async()=>{
  const d=await morning.day(date),teacher=d.teachers.find(t=>t.name==='Biasa Enam')!;
  const r=await morning.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:d.tasks.map(t=>({lessonId:t.id,teacherId:teacher.id,note:''}))},admin);
  expect(r.day.stats.assigned).toBe(2);expect(r.day.workloads.find(w=>w.id===teacher.id)?.teaching).toBe(6);expect(r.day.workloads.find(w=>w.id===teacher.id)?.blocked).toBe('');
  expect(r.day.workloads.find(w=>w.id===teacher.id)?.week).toBe(2);
 });
 test('PK requires admin and a reason, and cannot bypass time conflicts',async()=>{
  let d=await morning.day(date);await morning.mutate('reset',{date,key:key(),revision:d.revision,count:d.stats.activeAssignments,confirmed:true},admin);d=await morning.day(date);
  const pk=d.teachers.find(t=>t.name==='Penolong Kanan')!,entry={lessonId:d.tasks[0].id,teacherId:pk.id,note:'',pkOverride:'Tiada calon lain yang sesuai'};
  await expect(morning.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[entry]},ajk)).rejects.toMatchObject({status:403});
  await expect(morning.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{...entry,pkOverride:undefined}]},admin)).rejects.toThrow(/Penolong Kanan/);
  const result=await morning.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[entry]},admin);expect(result.day.stats.warnings).toBe(0);expect(result.day.tasks[0].assignment?.pkOverride).toBe(entry.pkOverride);
  const c=await local.db.read(tx=>context(tx,date));expect(candidateReasons(c,{...c.lessons.find(l=>l.teacherId===d.tasks[0].teacherId)!,start:450,end:480},pk.id,'',availability(c),true)).toContain('Bertindih dengan kelas asal.');
  const denied=await handle(new Request('http://localhost/api/candidates?date='+date+'&lessonId='+entry.lessonId+'&allowPK=1',{headers:{'X-Dev-User':ajk.email}}),{LOCAL_DEVELOPMENT:'true'},local.db);expect(denied.status).toBe(403);
 });
 test('afternoon import keeps morning teachers and assignments, and same teacher can be absent separately in each session',async()=>{
  const p:ImportRequest={label:'Petang',effectiveOn:today(),mapping:{},data:{teachers:[people[0],people[6]],rows:[1,2,3,4,5].flatMap(day=>[row(people[0],day,1,930),row(people[6],day,2,960)])}};
  const morningBefore=await morning.day(date),preview=await afternoon.previewImport(p);expect(preview.cancelled).toHaveLength(0);expect(preview.inactive).toHaveLength(0);
  await afternoon.commitImport(p,preview.token,key(),admin);let d=await afternoon.day(date);expect(d.teachers).toHaveLength(2);expect(d.tasks).toHaveLength(0);
  await afternoon.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers.find(t=>t.name==='Guru Asal')!.id,start:'00:00',end:'23:59',reason:'CRK'}]},ajk);
  d=await afternoon.day(date);const teacher=d.teachers.find(t=>t.name==='Guru Lapang')!;
  await afternoon.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{lessonId:d.tasks[0].id,teacherId:teacher.id,note:''}]},ajk);
  const final=await afternoon.day(date);await afternoon.mutate('reset',{date,key:key(),revision:final.revision,count:final.stats.activeAssignments,confirmed:true},ajk);
  expect((await afternoon.day(date)).stats.activeAssignments).toBe(0);expect((await morning.day(date)).stats.activeAssignments).toBe(morningBefore.stats.activeAssignments);
  expect((await morning.day(date)).absences[0].reason).toBe('MC');expect((await afternoon.day(date)).absences[0].reason).toBe('CRK');
 });
 test('overlapping original lessons in two sessions are rejected, and daily teaching load spans both sessions',async()=>{
  const p:ImportRequest={label:'Bertindih',effectiveOn:today(),mapping:{},data:{teachers:[people[1]],rows:[1,2,3,4,5].map(day=>row(people[1],day,1,450))}};
  await expect(afternoon.previewImport(p)).rejects.toThrow(/sesi lain/);
  const d=await afternoon.day(date),free=d.teachers.find(t=>t.name==='Guru Lapang')!;
  expect(d.workloads.find(w=>w.id===free.id)?.teaching).toBe(2);
 });
 test('a PK emergency override cannot assign an overlapping relief in the other session',async()=>{
  const p:ImportRequest={label:'Petang kedua',effectiveOn:today(),mapping:{},data:{teachers:[people[2],people[5]],rows:[1,2,3,4,5].flatMap(day=>[row(people[2],day,1,810),row(people[5],day,2,900)])}};
  const preview=await afternoon.previewImport(p);await afternoon.commitImport(p,preview.token,key(),admin);
  let d=await afternoon.day(date);await afternoon.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers.find(t=>t.name==='Biasa Tujuh')!.id,start:'00:00',end:'23:59',reason:'MC'}]},ajk);
  d=await afternoon.day(date);const pk=d.teachers.find(t=>t.name==='Penolong Kanan')!;
  expect((await afternoon.candidates(date,d.tasks[0].id,true)).candidates.find(t=>t.id===pk.id)!.reasons.join(' ')).toMatch(/relief lain/);
  await expect(afternoon.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{lessonId:d.tasks[0].id,teacherId:pk.id,note:'',pkOverride:'Tiada calon lain yang sesuai'}]},admin)).rejects.toMatchObject({status:409});
 });
 test('in-flight legacy absence writes and cancellations are mirrored during deployment',async()=>{
  const teacher=(await morning.day(date)).teachers[0],id=key();
  await local.engine.query(`INSERT INTO absences(id,date,teacher_id,teacher_name,start_min,end_min,reason,created_by,updated_by) VALUES($1,'2001-01-01',$2,$3,0,1439,'MC','test','test')`,[id,teacher.id,teacher.name]);
  expect((await local.engine.query<{status:string}>('SELECT status FROM session_absences WHERE id=$1',[id])).rows[0].status).toBe('AKTIF');
  await local.engine.query("UPDATE absences SET status='BATAL',updated_at=now() WHERE id=$1",[id]);
  expect((await local.engine.query<{status:string}>('SELECT status FROM session_absences WHERE id=$1',[id])).rows[0].status).toBe('BATAL');
 });
 test('absence in another session blocks overlapping actual time, not the entire other session day',async()=>{
  const c=await local.db.read(tx=>context(tx,date)),pk=c.teachers.find(t=>t.name==='Penolong Kanan')!,lesson=c.lessons.find(l=>l.period===13)!;
  const existing=c.assignments.find(a=>a.teacherId===pk.id&&a.status==='AKTIF')!;
  c.allAbsences!.push({id:'emergency-example',date,sessionId:'petang',teacherId:pk.id,teacherName:pk.name,start:0,end:1439,reason:'MC',status:'AKTIF',createdBy:admin.email});
  const index=availability(c);
  expect(candidateReasons(c,lesson,pk.id,existing.id,index,true)).toContain('Tidak hadir dalam tempoh ini.');
  expect(candidateReasons(c,{...lesson,start:750,end:780},pk.id,existing.id,index,true)).not.toContain('Tidak hadir dalam tempoh ini.');
  const d=await afternoon.day(date);await expect(afternoon.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:pk.id,start:'00:00',end:'23:59',reason:'MC'}]},admin)).rejects.toMatchObject({status:409});
 });
});
