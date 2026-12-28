import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { localDatabase } from '../scripts/local-db';
import { ReliefService } from '../worker/service';
import { handle } from '../worker/index';
import { clock, today, weekday } from '../shared/domain';
import type { Identity, ImportRequest } from '../shared/model';
import type { Database } from '../worker/db';

const admin:Identity={email:'admin@example.test',role:'admin',local:true};
const ajk:Identity={email:'ajk1@example.test',role:'coordinator',local:true};
let date=today();while(weekday(date)===0||weekday(date)===6)date=new Date(new Date(date+'T12:00:00Z').getTime()+86400000).toISOString().slice(0,10);
const fixture=():ImportRequest=>{
  const teachers=Array.from({length:8},(_,i)=>({sourceId:`G${i+1}`,name:`Cikgu Contoh ${i+1}`}));
  return {label:'Jilid 1',effectiveOn:today(),mapping:{},data:{teachers,rows:teachers.flatMap((t,i)=>[1,2,3,4,5].flatMap(day=>[i%2+1,...(i%3===0?[3]:[])].map(period=>({guru_id:t.sourceId,nama_guru:t.name,hari_no:day,waktu:period,masa_mula:clock((period+7)*60),masa_tamat:clock((period+7)*60+30),subjek_label:'ASK',kelas_label:`2 ${i+1}`}))))}};
};
let local:Awaited<ReturnType<typeof localDatabase>>,service:ReliefService;
beforeAll(async()=>{local=await localDatabase();service=new ReliefService(local.db);},30000);
afterAll(async()=>{await local.close();});
const key=()=>crypto.randomUUID();
async function add(index:number,who=admin){const d=await service.day(date);return service.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers[index].id,start:'00:00',end:'23:59',reason:'MC'}]},who);}

describe.sequential('PostgreSQL workflow',()=>{
  test('first import is previewed and committed; historical versions are native records',async()=>{
    const request=fixture(),preview=await service.previewImport(request);
    expect((await service.importInfo()).schedules).toHaveLength(0);
    expect(preview.teachers).toBe(8);
    await service.commitImport(request,preview.token,key(),admin);
    const d=await service.day(date);expect(d.teachers).toHaveLength(8);expect(d.schedule?.label).toBe('Jilid 1');
  });
  test('different concurrent absence inputs both persist',async()=>{
    await Promise.all([add(0),add(1,ajk)]);
    const d=await service.day(date);expect(d.absences).toHaveLength(2);
    expect(new Set(d.absences.map(a=>a.createdBy)).size).toBe(2);
  });
  test('idempotent retry returns saved result, duplicate teacher is rejected',async()=>{
    const d=await service.day(date),request={date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers[2].id,start:'09:00',end:'10:00',reason:'MESY(PPD)'}]};
    await service.mutate('absences',request,admin);
    expect((await service.mutate('absences',request,admin)).replay).toBe(true);
    await expect(service.mutate('absences',{...request,key:key()},admin)).rejects.toThrow(/sudah mempunyai/);
    expect((await service.day(date)).absences).toHaveLength(3);
  });
  test('one invalid row rolls the entire group back',async()=>{
    const d=await service.day(date);
    await expect(service.mutate('absences',{date,key:key(),scheduleId:d.schedule!.id,entries:[{teacherId:d.teachers[3].id,start:'00:00',end:'23:59',reason:'MC'},{teacherId:'missing',start:'00:00',end:'23:59',reason:''}]},admin)).rejects.toThrow();
    expect((await service.day(date)).absences).toHaveLength(3);
  });
  test('automatic proposal is read-only, then saves as one transaction',async()=>{
    const before=await service.day(date),p=await service.propose(date);
    expect((await service.day(date)).revision).toBe(before.revision);
    expect(p.choices.some(c=>c.teacherId)).toBe(true);
    const result=await service.mutate('assignments',{date,key:key(),scheduleId:p.scheduleId,entries:p.choices.filter(c=>c.teacherId),confirmed:true},ajk);
    expect(result.day.stats.warnings).toBe(0);expect(result.day.stats.assigned).toBe(p.choices.filter(c=>c.teacherId).length);
  });
  test('two users cannot assign the same lesson twice',async()=>{
    const d=await service.day(date);
    await service.mutate('reset',{date,key:key(),revision:d.revision,count:d.stats.activeAssignments,confirmed:true},admin);
    const p=await service.propose(date),choice=p.choices.find(c=>c.teacherId)!;
    const results=await Promise.allSettled([service.mutate('assignments',{date,key:key(),scheduleId:p.scheduleId,entries:[choice],confirmed:true},admin),service.mutate('assignments',{date,key:key(),scheduleId:p.scheduleId,entries:[choice],confirmed:true},ajk)]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect((await service.day(date)).stats.activeAssignments).toBe(1);
  });
  test('reset retains absence data and BATAL history, new proposals work',async()=>{
    const before=await service.day(date),absences=before.absences;
    await expect(service.mutate('reset',{date,key:key(),revision:'stale',count:1,confirmed:true},admin)).rejects.toThrow(/Data berubah/);
    const result=await service.mutate('reset',{date,key:key(),revision:before.revision,count:before.stats.activeAssignments,confirmed:true},admin);
    expect(result.day.absences).toEqual(absences);expect(result.day.stats.activeAssignments).toBe(0);
    const history=await local.engine.query<{n:number}>("SELECT count(*)::int AS n FROM assignments WHERE status='BATAL'");expect(history.rows[0].n).toBeGreaterThan(0);
    expect((await service.propose(date)).choices.length).toBeGreaterThan(0);
  });
  test('latest import preserves unchanged relief and rejects stale previews',async()=>{
    const p=await service.propose(date);
    await service.mutate('assignments',{date,key:key(),scheduleId:p.scheduleId,entries:p.choices.filter(c=>c.teacherId),confirmed:true},admin);
    const second=fixture();second.label='Jilid 2';const preview=await service.previewImport(second);
    expect(preview.cancelled).toHaveLength(0);expect(preview.retained).toBeGreaterThan(0);
    await service.commitImport(second,preview.token,key(),admin);
    await expect(service.commitImport(second,preview.token,key(),admin)).rejects.toThrow(/Pratonton/);
    const d=await service.day(date);expect(d.schedule?.label).toBe('Jilid 2');expect(d.stats.assigned).toBe(preview.retained);
    expect((await service.importInfo()).schedules).toHaveLength(2);
  });
  test('database failure after a write rolls back rows and revision',async()=>{
    const d=await service.day(date);
    const broken:Database={read:local.db.read,transaction:fn=>local.db.transaction(tx=>fn({query:async(sql,params)=>{if(sql.includes('INSERT INTO audit_events'))throw new Error('injected failure');return tx.query(sql,params);}}))};
    const failing=new ReliefService(broken);
    expect(d.stats.activeAssignments).toBeGreaterThan(0);
    await expect(failing.mutate('reset',{date,key:key(),revision:d.revision,count:d.stats.activeAssignments,confirmed:true},admin)).rejects.toThrow('injected failure');
    const after=await service.day(date);expect(after.revision).toBe(d.revision);expect(after.stats.activeAssignments).toBe(d.stats.activeAssignments);
  });
});
describe('Worker access checks',()=>{
  test('public dev headers cannot bypass production auth',async()=>{
    const r=await handle(new Request('https://example.workers.dev/api/day?date='+date,{headers:{'X-Dev-User':admin.email}}),{LOCAL_DEVELOPMENT:'true'},local.db);
    expect(r.status).toBe(503);
  });
  test('coordinator cannot import and cross-origin writes are rejected',async()=>{
    const r=await handle(new Request('http://127.0.0.1/api/import',{headers:{'X-Dev-User':'ajk1@example.test'}}),{LOCAL_DEVELOPMENT:'true'},local.db);expect(r.status).toBe(403);
    const bad=await handle(new Request('http://127.0.0.1/api/reset',{method:'POST',headers:{Origin:'https://attacker.invalid','Content-Type':'application/json'},body:'{}'}),{LOCAL_DEVELOPMENT:'true'},local.db);expect(bad.status).toBe(403);
  });
});
