import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {localDatabase} from '../scripts/local-db';
import {ReliefService} from '../worker/service';
import {PartnerService} from '../worker/partners';
import {MmiService} from '../worker/mmi';
import {PortalService} from '../worker/portal';
import {PrintingService} from '../worker/printing';
import {EmergencyService} from '../worker/emergency';
import {availability,candidateReasons,clock,dayView,suggest,today,weekday} from '../shared/domain';
import {context,type Database} from '../worker/db';
import type {Identity,ImportRequest} from '../shared/model';
import {handle} from '../worker/index';
const admin:Identity={email:'admin@example.test',role:'admin',local:true},ajk:Identity={email:'ajk1@example.test',role:'coordinator',local:true},key=()=>crypto.randomUUID();
let date=today();while([0,6].includes(weekday(date)))date=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);
let local:Awaited<ReturnType<typeof localDatabase>>,service:ReliefService,partners:PartnerService,mmi:MmiService,portal:PortalService,ruleId='',a='',b='',c='',assignmentId='',batchId='';
const token=()=>Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');let portalToken=token();
const until=new Date(Date.now()+90*86400000).toISOString().slice(0,10);
beforeAll(async()=>{local=await localDatabase();service=new ReliefService(local.db);partners=new PartnerService(local.db);mmi=new MmiService(local.db);portal=new PortalService(local.db);
 const people=['Guru A','Partner B','Calon C','Calon D'].map((name,i)=>({name,sourceId:'P'+i})),p:ImportRequest={label:'Ujian partner',effectiveOn:today(),mapping:{},data:{teachers:people,rows:people.flatMap((t,i)=>[1,2,3,4,5].flatMap(day=>(i===0?[1,2]:i===1?[1,3]:[i+3]).map(period=>({guru_id:t.sourceId,nama_guru:t.name,hari_no:day,waktu:period,masa_mula:clock(450+(period-1)*30),masa_tamat:clock(480+(period-1)*30),kelas_label:i===0||i===1&&period===1?'2 A':'2 '+i,subjek_label:'ASK'}))))}};const v=await service.previewImport(p);await service.commitImport(p,v.token,key(),admin);const d=await service.day(date);[a,b,c]=['Guru A','Partner B','Calon C'].map(name=>d.teachers.find(t=>t.name===name)!.id);
},30000);afterAll(async()=>local.close());
describe.sequential('Partner priority, teacher-scoped portal and frozen MMI activity',()=>{
 test('partner configuration is admin-only, idempotent and rejects ambiguous overlaps',async()=>{
  const raw={key:key(),date:today(),until:'',teacherA:a,teacherB:b,subject:'ask',classLabel:'2 a',coTeach:false,enabled:true,version:0};await expect(partners.save(raw,ajk)).rejects.toMatchObject({status:403});await partners.save(raw,admin);await partners.save(raw,admin);let info=await partners.list();expect(info.rules).toHaveLength(1);ruleId=String(info.rules[0].id);await expect(partners.save({...raw,key:key(),teacherB:c},admin)).rejects.toMatchObject({status:409});
  await expect(partners.save({...raw,key:key(),id:ruleId,version:0},admin)).rejects.toMatchObject({status:409});
 });
 test('present partner takes priority over lower-load candidates, but ordinary conflicting teaching remains blocked',async()=>{
  const d=await service.day(date);await service.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:a,start:'00:00',end:'23:59',reason:'MC private reason'}]},ajk);const proposed=await service.propose(date);expect(proposed.choices.find(x=>x.lessonId.endsWith('-W2'))!.teacherId).toBe(b);expect(proposed.choices.find(x=>x.lessonId.endsWith('-W1'))!.teacherId).not.toBe(b);
 });
 test('explicit co-teaching allows only the exact shared class; partner priority never bypasses other conflicts or limits',async()=>{
  await partners.save({key:key(),id:ruleId,date:today(),until:'',teacherA:a,teacherB:b,subject:'ASK',classLabel:'2 A',coTeach:true,enabled:true,version:1},admin);const proposed=await service.propose(date);expect(proposed.choices.every(x=>x.teacherId===b)).toBe(true);expect(proposed.choices.every(x=>x.recommendation==='Partner diutamakan')).toBe(true);
  const ctx=await local.db.read(tx=>context(tx,date)),lesson=ctx.lessons.find(l=>l.teacherId===a&&l.period===1)!;expect(candidateReasons(ctx,lesson,b)).toEqual([]);expect(candidateReasons(ctx,{...lesson,classLabel:'2 Z'},b)).toContain('Bertindih dengan kelas asal.');
  const limited={...ctx,teachers:ctx.teachers.map(t=>t.id===b?{...t,role:'KAUNSELOR' as const}:t),allLessons:[...ctx.allLessons!,{...lesson,id:'extra-b',teacherId:b,start:800,end:830}]};expect(candidateReasons(limited,lesson,b).join(' ')).toMatch(/ambang 3/);expect(suggest(limited).choices.every(x=>x.teacherId!==b)).toBe(true);
 });
 test('both absent in a shared class produce one replacement task and leave already saved unrelated duties unchanged',async()=>{
  const d=await service.day(date),saved=await service.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{lessonId:d.tasks.find(t=>t.period===2)!.id,teacherId:c,note:'Nota guru ganti'}]},ajk);assignmentId=saved.createdAssignmentIds![0];batchId=saved.batchId!;const before=(await local.engine.query('SELECT * FROM assignments WHERE id=$1',[assignmentId])).rows;
  await service.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:b,start:'00:00',end:'23:59',reason:'CRK private reason'}]},ajk);const current=await service.day(date),shared=current.tasks.find(t=>t.period===1)!;expect(shared.coveredLessonIds).toHaveLength(2);expect(shared.original).toContain('Guru A');expect(shared.original).toContain('Partner B');expect(current.tasks).toHaveLength(3);const proposed=await service.propose(date);expect(proposed.choices).toHaveLength(2);expect(proposed.choices.every(x=>x.teacherId!==a&&x.teacherId!==b)).toBe(true);expect((await local.engine.query('SELECT * FROM assignments WHERE id=$1',[assignmentId])).rows).toEqual(before);
  const save=await service.mutate('assignments',{date,key:key(),scheduleId:current.schedule!.id,confirmed:true,entries:proposed.choices},ajk);expect(save.day.stats.pending).toBe(0);expect(save.day.tasks.find(t=>t.period===1)!.assignment!.coveredLessonIds).toHaveLength(2);expect((await new PrintingService(local.db).report(date,{mode:'all'})).day.tasks).toHaveLength(3);
 });
 test('emergency after a shared-class assignment remains scoped and does not create duplicate coverage',async()=>{
  const d=await service.day(date),shared=d.tasks.find(t=>t.period===1)!,e=new EmergencyService(local.db),entry={teacherId:shared.assignment!.teacherId,start:'07:30',end:'08:00',reason:'URUSAN ANAK'},v=await e.preview({date,scheduleId:d.schedule!.id,entry});expect(v.affected).toHaveLength(1);const r=await e.commit({date,key:key(),scheduleId:d.schedule!.id,entry,token:v.token,confirmed:true},ajk);expect(r.day.tasks.filter(t=>!t.assignment)).toHaveLength(1);expect((await service.propose(date,r.emergency.pendingLessonIds)).choices).toHaveLength(1);
 });
 test('MMI recommendations fit grade/time and attachment preserves saved assignment and its print batch',async()=>{
  const recommended=await mmi.recommendations(assignmentId,date);expect(recommended.materials.length).toBeGreaterThan(0);expect(recommended.materials.every(m=>m.duration<=30&&m.levels.includes(2))).toBe(true);const material=recommended.materials[0],before=(await local.engine.query('SELECT * FROM assignments ORDER BY id')).rows,raw={date,key:key(),assignmentId,materialId:material.id,version:0};await mmi.attach(raw,ajk);expect((await mmi.attach(raw,ajk)).replay).toBe(true);expect((await local.engine.query('SELECT * FROM assignments ORDER BY id')).rows).toEqual(before);const d=await service.day(date);expect(d.tasks.find(t=>t.assignment?.id===assignmentId)!.assignment!.mmi?.id).toBe(material.id);expect((await new PrintingService(local.db).report(date,{mode:'batch',batchId})).day.tasks[0].assignment!.mmi?.id).toBe(material.id);
  await expect(mmi.attach({...raw,key:key(),version:0},ajk)).rejects.toMatchObject({status:409});
 });
 test('MMI editing is admin-only, URL schemes and unsuitable activity attachment are rejected; snapshots stay frozen',async()=>{
  const d=await service.day(date),snapshot=d.tasks.find(t=>t.assignment?.id===assignmentId)!.assignment!.mmi!,raw={...snapshot,title:'Edited activity',key:key()};await expect(mmi.save(raw,ajk)).rejects.toMatchObject({status:403});await expect(mmi.save({...raw,url:'javascript:alert(1)'},admin)).rejects.toThrow(/HTTPS/);await mmi.save(raw,admin);expect((await service.day(date)).tasks.find(t=>t.assignment?.id===assignmentId)!.assignment!.mmi!.title).toBe(snapshot.title);
  const bad={id:'',title:'Too long activity',subject:'',levels:[5],duration:90,instructions:'Read and discuss.',url:'',enabled:true,version:0,key:key()},bank=await mmi.save(bad,admin),id=bank.materials.find(m=>m.title===bad.title)!.id;await expect(mmi.attach({date,key:key(),assignmentId,materialId:id,version:1},ajk)).rejects.toMatchObject({status:409});
 });
 test('portal is admin-managed, expires and returns only linked teacher duties without absence reasons, tokens or emails',async()=>{
  const raw={teacherId:c,key:key(),enabled:true,token:portalToken,until,version:0};await expect(portal.save(raw,ajk)).rejects.toMatchObject({status:403});await portal.save(raw,admin);await portal.save(raw,admin);const info=await portal.day(portalToken,date,'pagi'),d=await service.day(date);expect(info.teacherName).toBe('Calon C');expect(info.duties.map(x=>x.id).sort()).toEqual(d.tasks.filter(t=>t.assignment?.teacherId===c).map(t=>t.assignment!.id).sort());expect(JSON.stringify(info)).not.toMatch(/private reason|example\.test|token_hash|portalToken/);expect(info.duties.find(t=>t.id===assignmentId)?.mmi).toBeTruthy();expect((await portal.day(portalToken,date,'petang')).duties).toHaveLength(0);
  const stored=JSON.stringify((await local.engine.query('SELECT * FROM teacher_portal_links')).rows);expect(stored).not.toContain(portalToken);expect(JSON.stringify((await local.engine.query('SELECT * FROM mutation_receipts')).rows)).not.toContain(portalToken);
 });
 test('portal rotation invalidates the old token; revoked links stop immediately and no data is written on reads',async()=>{
  const old=portalToken;portalToken=token();await portal.save({teacherId:c,key:key(),enabled:true,token:portalToken,until,version:1},admin);await expect(portal.day(old,date,'pagi')).rejects.toMatchObject({status:401});const before=(await local.engine.query('SELECT * FROM assignments ORDER BY id')).rows;await portal.day(portalToken,date,'pagi');expect((await local.engine.query('SELECT * FROM assignments ORDER BY id')).rows).toEqual(before);await portal.save({teacherId:c,key:key(),enabled:false,version:2},admin);await expect(portal.day(portalToken,date,'pagi')).rejects.toMatchObject({status:401});
  portalToken=token();await portal.save({teacherId:c,key:key(),enabled:true,token:portalToken,until,version:3},admin);await local.engine.query("UPDATE teacher_portal_links SET valid_until=now()-interval '1 second' WHERE teacher_id=$1",[c]);await expect(portal.day(portalToken,date,'pagi')).rejects.toMatchObject({status:401});
 });
 test('teacher endpoint enforces capability and rate limiter before reading database, never accepting a teacher ID in place of token',async()=>{
  const env={SCHOOL_NAME:'School',PORTAL_LIMITER:{limit:async()=>({success:true})},PORTAL_IP_LIMITER:{limit:async()=>({success:false})}},request=new Request('https://school.example/api/teacher/day?date='+date,{headers:{Authorization:'Bearer '+token()}}),unread:Database={read:async()=>{throw new Error('must not read');},transaction:async()=>{throw new Error('must not write');}};expect((await handle(request,env,unread)).status).toBe(429);expect((await handle(new Request('https://school.example/api/teacher/day?date='+date+'&teacherId='+c),env,unread)).status).toBe(401);expect((await handle(new Request('https://school.example/api/teacher/day',{method:'POST'}),env,unread)).status).toBe(405);
 });
 test('legacy duplicate shared-class assignments are retained and explicitly flagged instead of silently removed',async()=>{
  const ctx=await local.db.read(tx=>context(tx,date)),lessons=ctx.lessons.filter(l=>l.period===1&&(l.teacherId===a||l.teacherId===b)),template=ctx.assignments.find(x=>x.id===assignmentId)!;
  const assignments=lessons.map((l,i)=>({...template,id:'legacy-'+i,lessonId:l.id,originalId:l.teacherId,teacherId:i===0?c:ctx.teachers.find(t=>t.name==='Calon D')!.id,status:'AKTIF' as const}));
  const view=dayView({...ctx,assignments,allAssignments:assignments});expect(view.tasks.filter(t=>t.period===1)).toHaveLength(2);expect(view.tasks.filter(t=>t.period===1).every(t=>t.warnings.some(w=>w.includes('lebih daripada satu')))).toBe(true);expect(view.tasks.filter(t=>t.period===1).map(t=>t.assignment!.id).sort()).toEqual(['legacy-0','legacy-1']);
 });
 test('future partner disable keeps historical partner mapping and never changes saved assignments',async()=>{
  const future=new Date(new Date(date+'T12:00:00Z').getTime()+7*86400000).toISOString().slice(0,10),before=(await local.engine.query('SELECT * FROM assignments ORDER BY id')).rows;
  await partners.save({key:key(),id:ruleId,date:future,until:'',teacherA:a,teacherB:b,subject:'ASK',classLabel:'2 A',coTeach:true,enabled:false,version:2},admin);expect((await local.db.read(tx=>context(tx,date))).partners).toHaveLength(1);expect((await local.db.read(tx=>context(tx,future))).partners).toHaveLength(0);expect((await local.engine.query('SELECT * FROM assignments ORDER BY id')).rows).toEqual(before);
 });
});
