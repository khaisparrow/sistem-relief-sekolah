import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {localDatabase} from '../scripts/local-db';
import {ReliefService} from '../worker/service';
import {EmergencyService} from '../worker/emergency';
import {ExtraTeacherService,windowsValue} from '../worker/extra-teachers';
import {PrintingService} from '../worker/printing';
import {context,type Database} from '../worker/db';
import {today,weekday,clock,candidateReasons,availability,suggest} from '../shared/domain';
import type {Identity,ImportRequest} from '../shared/model';
import {handle} from '../worker/index';
const admin:Identity={email:'admin@example.test',role:'admin',local:true},ajk:Identity={email:'ajk1@example.test',role:'coordinator',local:true};
const key=()=>crypto.randomUUID();let date=today();while([0,6].includes(weekday(date)))date=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);
let local:Awaited<ReturnType<typeof localDatabase>>,service:ReliefService,emergency:EmergencyService,extras:ExtraTeacherService,printing:PrintingService;
const people=['Asal A','Asal B','Ganti C','Ganti D','Ganti E'].map((name,i)=>({sourceId:'T'+i,name}));
function payload():ImportRequest{return {label:'Jadual ujian kecemasan',effectiveOn:today(),mapping:{},data:{teachers:people,rows:people.flatMap((t,i)=>[1,2,3,4,5].flatMap(day=>(i===0?[1,2]:i===1?[3]:i===2?[4]:[5]).map(period=>({guru_id:t.sourceId,nama_guru:t.name,hari_no:day,waktu:period,masa_mula:clock(450+(period-1)*30),masa_tamat:clock(480+(period-1)*30),subjek_label:'ASK',kelas_label:'2 '+t.sourceId}))))}};}
async function absence(name:string,start='00:00',end='23:59'){const d=await service.day(date);return service.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers.find(t=>t.name===name)!.id,start,end,reason:'MC'}]},ajk);}
async function save(ids:string[],name:string){const d=await service.day(date);return service.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:ids.map(lessonId=>({lessonId,teacherId:d.teachers.find(t=>t.name===name)!.id,note:''}))},ajk);}
const rows=()=>local.engine.query<{id:string;status:string;teacher_id:string}>('SELECT * FROM assignments ORDER BY id').then(r=>r.rows);
beforeAll(async()=>{local=await localDatabase();service=new ReliefService(local.db);emergency=new EmergencyService(local.db);extras=new ExtraTeacherService(local.db);printing=new PrintingService(local.db);const p=payload(),v=await service.previewImport(p);await service.commitImport(p,v.token,key(),admin);},30000);
afterAll(async()=>local.close());
describe.sequential('Emergency changes preserve saved assignments and selective print is read-only',()=>{
 let oldBatch='',oldIds:string[]=[],otherId='',newBatch='',newIds:string[]=[],manualId='';
 test('batch receipt retries return exactly the same created IDs',async()=>{
  await absence('Asal A');await absence('Asal B');const d=await service.day(date),raw={date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:d.tasks.filter(t=>t.original==='Asal A').map(t=>({lessonId:t.id,teacherId:d.teachers.find(t=>t.name==='Ganti C')!.id,note:''}))};
  const r=await service.mutate('assignments',raw,ajk),replay=await service.mutate('assignments',raw,ajk);expect(replay.replay).toBe(true);expect(replay.createdAssignmentIds).toEqual(r.createdAssignmentIds);expect(replay.batchId).toBe(raw.key);oldBatch=r.batchId!;oldIds=r.createdAssignmentIds!;
  otherId=(await save(d.tasks.filter(t=>t.original==='Asal B').map(t=>t.id),'Ganti D')).createdAssignmentIds![0];
 });
 test('emergency preview makes no writes, rejects stale confirmation and cancels only affected duty',async()=>{
  const d=await service.day(date),entry={teacherId:d.teachers.find(t=>t.name==='Ganti C')!.id,start:'07:30',end:'08:00',reason:'KECEMASAN ANAK'},raw={date,scheduleId:d.schedule!.id,entry};
  const before=await rows(),v=await emergency.preview(raw);expect(v.affected.map(a=>a.id)).toEqual([d.tasks[0].assignment!.id]);expect(await rows()).toEqual(before);expect(v.newLessons).toHaveLength(0);
  await expect(emergency.commit({...raw,key:key(),token:'stale',confirmed:true},ajk)).rejects.toMatchObject({status:409});expect(await rows()).toEqual(before);
  const request={...raw,key:key(),token:v.token,confirmed:true},result=await emergency.commit(request,ajk);expect(result.emergency.cancelledAssignmentIds).toHaveLength(1);expect((await emergency.commit(request,ajk)).replay).toBe(true);
  const after=await rows();for(const r of before.filter(r=>r.id!==v.affected[0].id))expect(after.find(x=>x.id===r.id)).toEqual(r);expect(after.find(x=>x.id===v.affected[0].id)!.status).toBe('BATAL');expect(after.find(x=>x.id===otherId)!.status).toBe('AKTIF');
  const scoped=await service.propose(date,result.emergency.pendingLessonIds);expect(scoped.choices.map(x=>x.lessonId)).toEqual(result.emergency.pendingLessonIds);
  const replacement=await save(result.emergency.pendingLessonIds,'Ganti E');newBatch=replacement.batchId!;newIds=replacement.createdAssignmentIds!;
 });
 test('batch, selected and teacher-specific prints never fall back to old records and never mutate data',async()=>{
  const before=await rows(),receiptBefore=await local.engine.query('SELECT * FROM mutation_receipts ORDER BY key');
  const report=await printing.report(date,{mode:'batch',batchId:newBatch});expect(report.day.tasks.map(t=>t.assignment!.id)).toEqual(newIds);expect(report.day.tasks.some(t=>oldIds.includes(t.assignment!.id))).toBe(false);
  const selected=await printing.report(date,{mode:'selected',ids:[otherId]});expect(selected.day.tasks).toHaveLength(1);expect(selected.day.tasks[0].assignment!.id).toBe(otherId);
  const old=await printing.report(date,{mode:'batch',batchId:oldBatch});expect(old.day.tasks).toHaveLength(1);
  const teacherId=report.day.tasks[0].assignment!.teacherId;expect((await printing.report(date,{mode:'all',teacherId})).day.tasks.map(t=>t.assignment!.id)).toEqual(newIds);
  await expect(printing.report(date,{mode:'selected',ids:oldIds})).rejects.toMatchObject({status:409});await expect(printing.report(date,{mode:'batch',batchId:key()})).rejects.toMatchObject({status:409});await expect(printing.report(date,{mode:'batch',batchId:newBatch,teacherId:'wrong'})).rejects.toMatchObject({status:409});
  expect(await rows()).toEqual(before);expect((await local.engine.query('SELECT * FROM mutation_receipts ORDER BY key')).rows).toEqual(receiptBefore.rows);
 });
 test('expanding an existing absence keeps covered original lessons and unrelated assignments',async()=>{
  const d=await service.day(date),entry={teacherId:d.teachers.find(t=>t.name==='Ganti C')!.id,start:'08:00',end:'10:00',reason:'URUSAN ANAK'},before=await rows(),v=await emergency.preview({date,scheduleId:d.schedule!.id,entry});expect(v.existingAbsence).toBe(true);expect(v.start).toBe('07:30');expect(v.affected).toHaveLength(1);expect(v.newLessons).toHaveLength(1);
  await emergency.commit({date,scheduleId:d.schedule!.id,entry,key:key(),token:v.token,confirmed:true},ajk);const after=await rows();for(const row of before.filter(r=>r.id!==v.affected[0].id))expect(after.find(r=>r.id===row.id)).toEqual(row);
  expect((await service.day(date)).absences.filter(a=>a.teacherId===entry.teacherId)).toHaveLength(1);
 });
 test('audit failure rolls back cancellation and absence atomically',async()=>{
  const fault:Database={read:local.db.read,transaction:fn=>local.db.transaction(tx=>fn({query:(sql,p)=>{if(sql.includes('INSERT INTO audit_events'))throw new Error('audit unavailable');return tx.query(sql,p);}}))};
  const d=await service.day(date),raw={date,scheduleId:d.schedule!.id,entry:{teacherId:d.teachers.find(t=>t.name==='Ganti D')!.id,start:'00:00',end:'23:59',reason:'MC'}},before=await rows(),v=await emergency.preview(raw),oldAbsences=d.absences;
  expect(v.affected).toHaveLength(1);await expect(new EmergencyService(fault).commit({...raw,key:key(),token:v.token,confirmed:true},ajk)).rejects.toThrow('audit unavailable');expect(await rows()).toEqual(before);expect((await service.day(date)).absences).toEqual(oldAbsences);
 });
 test('manual counsellor creation is admin-only, idempotent and requires explicit availability',async()=>{
  const raw={key:key(),name:'Kaunselor Manual',kind:'KAUNSELOR',role:'KAUNSELOR',date:today(),until:'',enabled:true,autoSuggest:false,sessions:['pagi'],windows:[],version:0};
  await expect(extras.save(raw,ajk)).rejects.toMatchObject({status:403});const saved=await extras.save(raw,admin);manualId=saved.savedId;expect((await extras.save(raw,admin)).savedId).toBe(manualId);expect(saved.teachers.filter(t=>t.name==='Kaunselor Manual')).toHaveLength(1);
  await expect(extras.save({...raw,key:key()},admin)).rejects.toMatchObject({status:409});const c=await local.db.read(tx=>context(tx,date)),lesson=c.lessons[0];expect(c.teachers.find(t=>t.id===manualId)?.role).toBe('KAUNSELOR');expect(candidateReasons(c,lesson,manualId)).toContain('Di luar waktu tersedia guru tambahan.');expect(suggest(c).choices.every(x=>x.teacherId!==manualId)).toBe(true);
 });
 test('manual-only availability excludes automatic suggestions; automatic opt-in and practicum end dates enforced',async()=>{
  expect(windowsValue([{sessionId:'pagi',day:weekday(date),start:'07:30',end:'08:00'},{sessionId:'pagi',day:weekday(date),start:'08:00',end:'10:00'}],['pagi'])).toHaveLength(1);
  const raw={key:key(),teacherId:manualId,kind:'KAUNSELOR',role:'KAUNSELOR',date:today(),until:'',enabled:true,autoSuggest:false,sessions:['pagi'],windows:[{sessionId:'pagi',day:weekday(date),start:'07:30',end:'10:00'}],version:1};await extras.save(raw,admin);
  let c=await local.db.read(tx=>context(tx,date));expect(candidateReasons(c,c.lessons[0],manualId)).toEqual([]);expect(suggest(c).choices.every(x=>x.teacherId!==manualId)).toBe(true);
  await extras.save({...raw,key:key(),autoSuggest:true,version:2},admin);c=await local.db.read(tx=>context(tx,date));expect(candidateReasons(c,c.lessons[0],manualId,'',availability(c),false,true)).toEqual([]);
  await expect(extras.save({...raw,key:key(),kind:'PRAKTIKUM',role:'BIASA',version:3},admin)).rejects.toThrow(/tamat praktikum/);
  const tomorrow=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);await extras.save({...raw,key:key(),date:tomorrow,until:tomorrow,enabled:false,version:3},admin);expect((await service.day(date)).teachers.some(t=>t.id===manualId)).toBe(true);expect((await service.day(tomorrow)).teachers.some(t=>t.id===manualId)).toBe(false);
 });
 test('import keeps supplementary teachers and their assignments, and later official roster matches identity',async()=>{
  const raw={key:key(),name:'Praktikum Manual',kind:'PRAKTIKUM',role:'BIASA',date:today(),until:'2099-12-31',enabled:true,autoSuggest:false,sessions:['pagi'],windows:[{sessionId:'pagi',day:weekday(date),start:'07:30',end:'10:00'}],version:0};const id=(await extras.save(raw,admin)).savedId,d=await service.day(date),pending=d.tasks.find(t=>!t.assignment)!;
  await save([pending.id],'Praktikum Manual');const before=(await rows()).filter(r=>r.teacher_id===id),p=payload(),v=await service.previewImport(p);expect(v.inactive.some(t=>t.id===id)).toBe(false);expect(v.cancelled.some(a=>before.some(r=>r.id===a.id))).toBe(false);await service.commitImport(p,v.token,key(),admin);expect((await service.day(date)).teachers.some(t=>t.id===id)).toBe(true);for(const row of before)expect((await rows()).find(r=>r.id===row.id)).toEqual(row);
  p.data.teachers.push({sourceId:'PRAK',name:'Praktikum Manual'});p.data.rows.push(...[1,2,3,4,5].map(day=>({guru_id:'PRAK',nama_guru:'Praktikum Manual',hari_no:day,waktu:6,masa_mula:'10:00',masa_tamat:'10:30',subjek_label:'ASK',kelas_label:'3 A'})));const v2=await service.previewImport(p);expect(v2.newTeachers).toBe(0);await service.commitImport(p,v2.token,key(),admin);const final=await service.day(date);expect(final.teachers.filter(t=>t.name==='Praktikum Manual').map(t=>t.id)).toEqual([id]);expect(final.teachers.find(t=>t.id===id)?.extra).toBeNull();
 });
 test('API restricts extra-teacher management and rejects foreign-origin writes',async()=>{
  const env={LOCAL_DEVELOPMENT:'true'},headers={'X-Dev-User':ajk.email,'Content-Type':'application/json'};expect((await handle(new Request('http://localhost/api/extra-teachers',{headers}),env,local.db)).status).toBe(403);
  expect((await handle(new Request('http://localhost/api/print',{method:'POST',headers:{...headers,Origin:'https://evil.example'},body:JSON.stringify({date,mode:'all'})}),env,local.db)).status).toBe(403);
  expect((await handle(new Request('http://localhost/api/print',{method:'POST',headers,body:JSON.stringify({date,mode:'all'})}),env,local.db)).status).toBe(200);
 });
 test('emergency detects actual overlapping duties in the other session and keeps later duties intact',async()=>{
  const isolated=await localDatabase();try{
   const morning=new ReliefService(isolated.db),afternoon=new ReliefService(isolated.db,undefined,'petang'),p=payload();let v=await morning.previewImport(p);await morning.commitImport(p,v.token,key(),admin);
   let d=await morning.day(date);const teacherId=d.teachers.find(t=>t.name==='Ganti C')!.id;
   await morning.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers.find(t=>t.name==='Asal A')!.id,start:'00:00',end:'23:59',reason:'MC'}]},ajk);d=await morning.day(date);
   await morning.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{lessonId:d.tasks[0].id,teacherId,note:''}]},ajk);
   const ap:ImportRequest={label:'Petang bertindih masa sebenar',effectiveOn:today(),mapping:{},data:{teachers:[people[1],people[2],people[3]],rows:[1,2,3,4,5].flatMap(day=>[{i:1,p:1,start:480},{i:1,p:2,start:660},{i:2,p:3,start:690},{i:3,p:4,start:720}].map(x=>({guru_id:people[x.i].sourceId,nama_guru:people[x.i].name,hari_no:day,waktu:x.p,masa_mula:clock(x.start),masa_tamat:clock(x.start+30),subjek_label:'BM',kelas_label:'3 P'})))}};
   v=await afternoon.previewImport(ap);await afternoon.commitImport(ap,v.token,key(),admin);d=await afternoon.day(date);await afternoon.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers.find(t=>t.name==='Asal B')!.id,start:'00:00',end:'23:59',reason:'MC'}]},ajk);d=await afternoon.day(date);
   const assigned=await afternoon.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:d.tasks.map(t=>({lessonId:t.id,teacherId,note:'Dua waktu petang'}))},ajk),later=assigned.day.tasks.find(t=>t.start===660)!.assignment!;
   const e=new EmergencyService(isolated.db),m=await morning.day(date),raw={date,scheduleId:m.schedule!.id,entry:{teacherId,start:'07:30',end:'08:30',reason:'KECEMASAN'}},preview=await e.preview(raw);expect(preview.affected.map(x=>x.sessionId).sort()).toEqual(['pagi','petang']);
   const result=await e.commit({...raw,key:key(),confirmed:true,token:preview.token},ajk);expect(result.emergency.affectedSessions.sort()).toEqual(['pagi','petang']);expect(result.emergency.pendingLessonIds.every(id=>!id.includes('SPETANG'))).toBe(true);expect((await afternoon.day(date)).tasks.find(t=>t.start===660)!.assignment).toEqual(later);expect((await afternoon.day(date)).stats.pending).toBe(1);
  }finally{await isolated.close();}
 });
});
