import {afterAll,beforeAll,describe,expect,test} from 'vitest';
import {localDatabase} from '../scripts/local-db';
import {ReliefService} from '../worker/service';
import {SupplementaryService} from '../worker/supplementary';
import {PrintingService} from '../worker/printing';
import {PortalService} from '../worker/portal';
import {today,weekday,clock} from '../shared/domain';
import type {Identity,ImportRequest} from '../shared/model';
const admin:Identity={email:'admin@example.test',role:'admin',local:true},ajk:Identity={email:'ajk1@example.test',role:'coordinator',local:true};
const key=()=>crypto.randomUUID();let date=today();while(weekday(date)!==4)date=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);
let local:Awaited<ReturnType<typeof localDatabase>>,relief:ReliefService,supplement:SupplementaryService;
const people=[{sourceId:'R',name:'Rosmawati Contoh'},{sourceId:'A',name:'Guru A Contoh'},{sourceId:'B',name:'Guru B Contoh'}];
function payload():ImportRequest{return {label:'Induk petang',effectiveOn:today(),mapping:{},data:{teachers:people,rows:people.flatMap((t,i)=>(i===0?[855,885,935,965,995]:i===1?[710,740]:[1100]).map((start,j)=>({guru_id:t.sourceId,nama_guru:t.name,hari_no:4,waktu:j+1,masa_mula:clock(start),masa_tamat:clock(start+30),subjek_label:'ASK',kelas_label:i===0?'PER':'2'+t.sourceId})))}};}
async function info(){return supplement.list(date,admin);}
async function request(){const d=await info(),teacherId=d.teachers.find(t=>t.name===people[0].name)!.id;return {date,revision:d.revision,entries:[{teacherId,day:4,start:710,end:770,count:2,subject:'BJ',classLabel:'T2',until:'2100-12-31'},{teacherId,day:4,start:770,end:830,count:2,subject:'BJ',classLabel:'T3',until:'2100-12-31'}]};}
async function save(raw:Record<string,unknown>){const preview=await supplement.preview(raw,admin);await supplement.commit({payload:raw,token:preview.token,key:key(),confirmed:true},admin);return preview;}
beforeAll(async()=>{local=await localDatabase();relief=new ReliefService(local.db,undefined,'petang');supplement=new SupplementaryService(local.db,'petang');const p=payload(),v=await relief.previewImport(p);await relief.commitImport(p,v.token,key(),admin);},30000);
afterAll(async()=>local.close());
describe.sequential('Supplementary weekly teaching',()=>{
 test('admin-only writes and previews are read-only; overlap with main or duplicate is rejected',async()=>{
  const raw=await request();await expect(supplement.preview(raw,ajk)).rejects.toMatchObject({status:403});
  const first=await supplement.preview(raw,admin);expect(first.periods).toBe(4);expect((await info()).entries).toEqual([]);
  await expect(supplement.preview({...raw,entries:[{...raw.entries[0],start:855,end:915}]},admin)).rejects.toThrow(/induk/);
  await expect(supplement.preview({...raw,entries:[raw.entries[0],raw.entries[0]]},admin)).rejects.toThrow(/berulang/);
  await expect(supplement.preview({...raw,entries:[{...raw.entries[0],count:7}]},admin)).rejects.toThrow(/bilangan/);
 });
 test('5 main + 4 additional = 9; new invalid duties preview as BATAL, unrelated assignments retained',async()=>{
  const d=await relief.day(date),a=d.teachers.find(t=>t.name===people[1].name)!,r=d.teachers.find(t=>t.name===people[0].name)!,b=d.teachers.find(t=>t.name===people[2].name)!;
  await relief.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:a.id,start:'00:00',end:'23:59',reason:'MC'}]},ajk);
  const pending=await relief.day(date);
  await relief.mutate('assignments',{date,key:key(),scheduleId:d.schedule!.id,confirmed:true,entries:[{lessonId:pending.tasks[0].id,teacherId:r.id,note:''},{lessonId:pending.tasks[1].id,teacherId:b.id,note:''}]},ajk);
  const before=(await local.engine.query<{id:string;teacher_id:string;updated_at:string}>("SELECT id,teacher_id,updated_at::text FROM assignments WHERE status='AKTIF'")).rows;
  const raw=await request(),p=await supplement.preview(raw,admin);expect(p.cancelled).toHaveLength(1);expect(p.cancelled[0].teacherName).toBe(people[0].name);
  const body={payload:raw,token:p.token,key:key(),confirmed:true};await supplement.commit(body,admin);await supplement.commit(body,admin);
  const after=await relief.day(date),load=after.workloads.find(w=>w.id===r.id)!;expect([load.baseTeaching,load.supplementaryTeaching,load.teaching]).toEqual([5,4,9]);expect(load.blocked).toContain('9 waktu');
  const other=before.find(x=>x.teacher_id===b.id)!;const kept=(await local.engine.query<{status:string;updated_at:string}>('SELECT status,updated_at::text FROM assignments WHERE id=$1',[other.id])).rows[0];expect(kept).toEqual({status:'AKTIF',updated_at:other.updated_at});
  const previous=new Date(new Date(date+'T12:00:00Z').getTime()-7*86400000).toISOString().slice(0,10);expect((await relief.day(previous)).tasks.some(t=>t.supplementary)).toBe(false);
 });
 test('absence creates supplementary tasks with actual times, saving/printing/portal succeeds through lesson foreign keys',async()=>{
  const d=await relief.day(date),r=d.teachers.find(t=>t.name===people[0].name)!,b=d.teachers.find(t=>t.name===people[2].name)!;
  await relief.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:r.id,start:'00:00',end:'23:59',reason:'CRK'}]},ajk);
  const day=await relief.day(date),tasks=day.tasks.filter(t=>t.supplementary);expect(tasks).toHaveLength(4);expect(tasks.map(t=>[t.start,t.end])).toEqual([[710,740],[740,770],[770,800],[800,830]]);
  const result=await relief.mutate('assignments',{date,key:key(),scheduleId:day.schedule!.id,confirmed:true,entries:[{lessonId:tasks[0].id,teacherId:b.id,note:'Ujian tambahan'}]},ajk);
  const print=await new PrintingService(local.db,undefined,'petang').report(date,{mode:'batch',batchId:result.batchId});expect(print.day.tasks[0].supplementary).toBe(true);
  const portal=await new PortalService(local.db).sharedDay(b.id,date,'petang');expect(portal.duties.some(t=>t.start===710&&t.end===740)).toBe(true);
 });
 test('unchanged entries retain IDs and assignments; import preserves additions; stale preview cannot commit',async()=>{
  const d=await info(),raw={date,revision:d.revision,entries:d.entries};const p=await supplement.preview(raw,admin);expect(p.cancelled).toHaveLength(0);await save(raw);
  const before=await relief.day(date),active=before.tasks.find(t=>t.supplementary&&t.assignment)!.assignment!.id;
  const imported=payload();imported.label='Induk baharu';const v=await relief.previewImport(imported);expect(v.cancelled.some(a=>a.id===active)).toBe(false);await relief.commitImport(imported,v.token,key(),admin);
  const after=await relief.day(date);expect(after.tasks.filter(t=>t.supplementary)).toHaveLength(4);expect(after.tasks.some(t=>t.assignment?.id===active)).toBe(true);
  await expect(supplement.commit({payload:raw,token:p.token,key:key(),confirmed:true},admin)).rejects.toMatchObject({status:409});
 });
 test('removing additional teaching previews cancellation, keeps historical source rows and allows future expiry',async()=>{
  const d=await info(),raw={date,revision:d.revision,entries:[]};const p=await save(raw);expect(p.cancelled).toHaveLength(1);
  expect((await relief.day(date)).tasks.some(t=>t.supplementary)).toBe(false);expect(Number((await local.engine.query<{n:number}>('SELECT count(*)::int AS n FROM supplementary_entries')).rows[0].n)).toBe(2);
 });
 test('future supplementary versions respect start/expiry and are checked by a main import effective before them',async()=>{
  const future=new Date(new Date(date+'T12:00:00Z').getTime()+7*86400000).toISOString().slice(0,10),later=new Date(new Date(future+'T12:00:00Z').getTime()+7*86400000).toISOString().slice(0,10);
  const raw=await request();raw.date=future;raw.entries=raw.entries.map(e=>({...e,until:future}));await save(raw);
  const r=(await info()).teachers.find(t=>t.name===people[0].name)!.id;
  expect((await relief.day(date)).workloads.find(w=>w.id===r)!.teaching).toBe(5);
  expect((await relief.day(future)).workloads.find(w=>w.id===r)!.teaching).toBe(9);
  expect((await relief.day(later)).workloads.find(w=>w.id===r)!.teaching).toBe(5);
  const p=payload();p.data.rows.push({guru_id:'R',nama_guru:people[0].name,hari_no:4,waktu:6,masa_mula:'11:50',masa_tamat:'12:20',subjek_label:'BJ',kelas_label:'T2'});
  await expect(relief.previewImport(p)).rejects.toThrow(/tambahan/);
 });
});
