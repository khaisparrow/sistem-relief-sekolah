import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {localDatabase} from '../scripts/local-db';
import {ReliefService} from '../worker/service';
import {PortalService} from '../worker/portal';
import {ExtraTeacherService} from '../worker/extra-teachers';
import {MmiService} from '../worker/mmi';
import {handle} from '../worker/index';
import {clock,today,weekday} from '../shared/domain';
import type {Identity,ImportRequest} from '../shared/model';
import type {Database} from '../worker/db';
const admin:Identity={email:'admin@example.test',role:'admin',local:true},key=()=>crypto.randomUUID();
let date=today();while([0,6].includes(weekday(date)))date=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);
let local:Awaited<ReturnType<typeof localDatabase>>,service:ReliefService,portal:PortalService,a='',b='',c='',extraId='',assignmentId='',privateToken='';
const env={SCHOOL_NAME:'School',PORTAL_IP_LIMITER:{limit:async()=>({success:true})}};
beforeAll(async()=>{
 local=await localDatabase();service=new ReliefService(local.db);portal=new PortalService(local.db,'School');
 const people=['Asal','Ganti','Lapang'].map((name,i)=>({sourceId:'S'+i,name}));const p:ImportRequest={label:'Shared portal',effectiveOn:today(),mapping:{},data:{teachers:people,rows:people.flatMap((t,i)=>[1,2,3,4,5].map(day=>({guru_id:t.sourceId,nama_guru:t.name,hari_no:day,waktu:i+1,masa_mula:clock(450+i*30),masa_tamat:clock(480+i*30),kelas_label:'2 A',subjek_label:'ASK'})))}};const preview=await service.previewImport(p);await service.commitImport(p,preview.token,key(),admin);const d=await service.day(date);[a,b,c]=['Asal','Ganti','Lapang'].map(name=>d.teachers.find(t=>t.name===name)!.id);
 await service.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:a,start:'00:00',end:'23:59',reason:'MC - do not publish this reason'}]},admin);const tasks=(await service.day(date)).tasks;assignmentId=(await service.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{lessonId:tasks[0].id,teacherId:b,note:'Bawa buku latihan'}]},admin)).createdAssignmentIds![0];
 const mmi=new MmiService(local.db),material=(await mmi.recommendations(assignmentId,date)).materials[0];await mmi.attach({date,key:key(),assignmentId,version:0,materialId:material.id},admin);
 privateToken=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');await portal.save({key:key(),teacherId:b,version:0,enabled:true,token:privateToken,until:today()},admin);
 extraId=(await new ExtraTeacherService(local.db).save({key:key(),name:'Kaunselor Tambahan',kind:'KAUNSELOR',role:'KAUNSELOR',date:today(),until:'',enabled:true,autoSuggest:false,sessions:['pagi'],windows:[],version:0},admin)).savedId;
},30000);afterAll(async()=>local.close());
describe.sequential('Shared portal exposes the agreed read-only roster and selected teacher duties',()=>{
 test('public roster returns only ID and name, includes active extra teachers and respects session/date',async()=>{
  const roster=await portal.sharedTeachers(date,'pagi');expect(roster.teachers.map(t=>t.id).sort()).toEqual([a,b,c,extraId].sort());expect(roster.teachers.every(t=>Object.keys(t).sort().join(',')==='id,name')).toBe(true);expect((await portal.sharedTeachers(date,'petang')).teachers).toEqual([]);expect((await portal.sharedTeachers('2000-01-01','pagi')).teachers).toEqual([]);expect(roster.schoolName).toBe('School');
 });
 test('shared mode needs no per-teacher link and returns the same limited duty fields as the personal portal',async()=>{
  expect(await portal.sharedDay(b,date,'pagi')).toEqual(await portal.day(privateToken,date,'pagi'));const result=await portal.sharedDay(b,date,'pagi');expect(result.duties.map(t=>t.id)).toEqual([assignmentId]);expect(result.duties[0].mmi).toBeTruthy();expect(result.duties[0].note).toBe('Bawa buku latihan');expect((await portal.sharedDay(c,date,'pagi')).duties).toEqual([]);expect(JSON.stringify(result)).not.toMatch(/do not publish|example\.test|createdBy|pkOverride|token_hash/);
 });
 test('public GET works without AJK identity, requires a valid selected teacher and uses no-store responses',async()=>{
  const response=await handle(new Request('https://school.example/api/shared/teachers?date='+date),env,local.db);expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('no-store');expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');expect(response.headers.get('X-Robots-Tag')).toContain('noindex');
  const result=await handle(new Request('https://school.example/api/shared/day?date='+date+'&teacherId='+b),env,local.db);expect(result.status).toBe(200);expect((await result.json() as {teacherName:string}).teacherName).toBe('Ganti');await expect(portal.sharedDay(c,date,'petang')).rejects.toMatchObject({status:404});await expect(portal.sharedDay('missing',date,'pagi')).rejects.toMatchObject({status:404});
 });
 test('all reads leave assignment records, revisions, audit events and personal links unchanged',async()=>{
  const snapshot=async()=>Promise.all(['assignments','session_absences','daily_revisions','audit_events','teacher_portal_links','mutation_receipts','assignment_mmi'].map(table=>local.engine.query('SELECT * FROM '+table+' ORDER BY 1').then(r=>r.rows)));const before=await snapshot();await portal.sharedTeachers(date,'pagi');await portal.sharedDay(b,date,'pagi');await portal.sharedDay(c,date,'pagi');expect(await snapshot()).toEqual(before);
 });
 test('public routes reject writes and rate-limit before accessing the database; invalid parameters fail safely',async()=>{
  const unread:Database={read:async()=>{throw new Error('must not read');},transaction:async()=>{throw new Error('must not write');}},blocked={PORTAL_IP_LIMITER:{limit:async()=>({success:false})}};
  for(const path of ['teachers','day'])expect((await handle(new Request('https://school.example/api/shared/'+path,{method:'POST',body:'{}'}),env,unread)).status).toBe(405);
  expect((await handle(new Request('https://school.example/api/shared/teachers?date='+date),blocked,unread)).status).toBe(429);expect((await handle(new Request('https://school.example/api/shared/teachers?date='+date),{},unread)).status).toBe(503);expect((await handle(new Request('https://school.example/api/shared/day?date='+date),env,unread)).status).toBe(400);expect((await handle(new Request('https://school.example/api/shared/teachers?date=invalid'),env,unread)).status).toBe(400);
 });
 test('personal link scope remains fixed even when another teacher ID is supplied, and revocation does not affect shared mode',async()=>{
  const r=await handle(new Request('https://school.example/api/teacher/day?date='+date+'&teacherId='+c,{headers:{Authorization:'Bearer '+privateToken}}),{...env,PORTAL_LIMITER:{limit:async()=>({success:true})}},local.db);expect(r.status).toBe(200);expect((await r.json() as {teacherName:string}).teacherName).toBe('Ganti');
  await portal.save({key:key(),teacherId:b,version:1,enabled:false},admin);await expect(portal.day(privateToken,date,'pagi')).rejects.toMatchObject({status:401});expect((await portal.sharedDay(b,date,'pagi')).teacherName).toBe('Ganti');expect((await handle(new Request('https://school.example/api/teacher/day?date='+date),env,local.db)).status).toBe(401);
 });
 test('shared roster follows the timetable effective on the selected date and keeps an omitted teacher with an active relief duty',async()=>{
  const future=new Date(new Date(date+'T12:00:00Z').getTime()+7*86400000).toISOString().slice(0,10),p:ImportRequest={label:'Later roster',effectiveOn:future,mapping:{},data:{teachers:[{sourceId:'N',name:'New teacher'}],rows:[1,2,3,4,5].map(day=>({guru_id:'N',nama_guru:'New teacher',hari_no:day,waktu:1,masa_mula:'07:30',masa_tamat:'08:00',kelas_label:'2 B',subjek_label:'BM'}))}};p.mapping.N='NEW';const v=await service.previewImport(p);await service.commitImport(p,v.token,key(),admin);expect((await portal.sharedTeachers(date,'pagi')).teachers.some(t=>t.id===b)).toBe(true);expect((await portal.sharedTeachers(future,'pagi')).teachers.some(t=>t.id===b)).toBe(false);
  // Explicit current-duty inclusion is independent of the denormalized teachers.active flag.
  await local.engine.query('UPDATE teachers SET active=false WHERE id=$1',[b]);expect((await portal.sharedTeachers(date,'pagi')).teachers.some(t=>t.id===b)).toBe(true);expect((await portal.sharedDay(b,date,'pagi')).duties).toHaveLength(1);
 });
});
