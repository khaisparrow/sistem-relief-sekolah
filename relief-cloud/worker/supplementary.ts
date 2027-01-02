import {assert,candidateReasons,clock,dateValue,nameKey,overlaps,text,today} from '../shared/domain';
import type {Context,Identity,SessionId,Teacher} from '../shared/model';
import {context,type Database,type SqlClient} from './db';
import {hash} from './service';
import {activeSupplement,materialiseSupplement,supplementLessons,type SupplementEntry} from './supplementary-data';

export class SupplementaryService{
 constructor(private db:Database,private session:SessionId='pagi'){}
 async list(date:string,identity:Identity){assert(identity.role==='admin','Jadual tambahan hanya untuk pentadbir.',403);dateValue(date);return this.db.read(async tx=>{
  const c=await context(tx,date,this.session);
  const latest=(await tx.query<{id:string;date:string}>(`SELECT id,effective_on::text AS date FROM supplementary_sets WHERE session_id=$1 ORDER BY effective_on DESC,created_at DESC,id DESC LIMIT 1`,[this.session])).rows[0];
  return {hasMain:!!c.schedule,teachers:c.teachers,entries:await activeSupplement(tx,date,this.session),revision:c.schoolRevision,latest:latest||null};
 });}
 private async plan(tx:SqlClient,raw:Record<string,unknown>){
  const date=dateValue(raw.date);assert(date>=today(),'Tarikh perubahan mesti hari ini atau selepasnya.');
  const school=(await tx.query<{revision:number}>('SELECT revision FROM school WHERE id=1')).rows[0];
  assert(school&&Number(raw.revision)===Number(school.revision),'Data berubah. Muat semula sebelum menyimpan.',409);
  const last=(await tx.query<{date:string}>(`SELECT effective_on::text AS date FROM supplementary_sets WHERE session_id=$1 ORDER BY effective_on DESC,created_at DESC,id DESC LIMIT 1`,[this.session])).rows[0];
  assert(!last||date>=last.date,'Tarikh perubahan mendahului versi tambahan terakhir.');
  const c=await context(tx,date,this.session);assert(c.schedule,'Import jadual induk bagi sesi ini dahulu.');
  assert(Array.isArray(raw.entries)&&raw.entries.length<=200,'Maksimum 200 entri tambahan.');
  const entries:SupplementEntry[]=[];
  for(const item of raw.entries){
   assert(item&&typeof item==='object','Entri tidak sah.');
   const e=item as Record<string,unknown>,teacherId=text(e.teacherId,100),day=Number(e.day),start=Number(e.start),end=Number(e.end),count=Number(e.count),until=dateValue(e.until||'2100-12-31'),subject=text(e.subject,300),classLabel=text(e.classLabel,300),room=text(e.room||'',150);
   assert(c.teachers.some(t=>t.id===teacherId&&!t.extra),'Pilih guru daripada jadual induk sesi dan tarikh ini.');
   assert(Number.isInteger(day)&&day>=1&&day<=5&&Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end<=1439&&start<end&&end-start<=360,'Semak hari dan masa tambahan.');
   assert(Number.isInteger(count)&&count>=1&&count<=12&&(end-start)%count===0&&(end-start)/count>=10&&(end-start)/count<=60,'Isi bilangan waktu yang sepadan dengan tempoh pengajaran (10–60 minit setiap waktu).');
   assert(subject&&classLabel&&until>=date,'Isi subjek, kelas dan tarikh tamat yang sah.');
   const content={teacherId,day,start,end,count,subject,classLabel,room,until};
   const id='SUP-'+(await hash({session:this.session,...content})).slice(0,32);
   assert(!entries.some(o=>o.teacherId===teacherId&&o.day===day&&overlaps(o.start,o.end,start,end)),'Entri tambahan guru bertindih atau berulang.');entries.push({id,...content});
  }
  // Validate every main edition that could be in force during this supplementary period.
  const base=(await tx.query<{teacherId:string;day:number;start:number;end:number;effective:string;session:string}>(`SELECT l.teacher_id AS "teacherId",l.day,l.start_min AS start,l.end_min AS "end",s.effective_on::text AS effective,s.session_id AS session FROM lessons l JOIN schedules s ON s.id=l.schedule_id WHERE l.supplementary_entry_id IS NULL AND (s.effective_on>=$1::date OR s.id IN(SELECT DISTINCT ON(session_id) id FROM schedules WHERE NOT is_supplementary AND effective_on<=$1::date ORDER BY session_id,effective_on DESC,imported_at DESC,id DESC))`,[date])).rows;
  for(const e of entries){const clash=base.find(l=>l.effective<=e.until&&l.teacherId===e.teacherId&&l.day===e.day&&overlaps(l.start,l.end,e.start,e.end));assert(!clash,`${c.teachers.find(t=>t.id===e.teacherId)?.name}: ${clock(e.start)}–${clock(e.end)} bertindih dengan jadual induk. Jangan masukkan kelas induk semula.`);}
  const dates=(await tx.query<{date:string}>(`SELECT DISTINCT date::text FROM assignments WHERE date>=$1::date AND status='AKTIF' ORDER BY date`,[date])).rows;
  const cancelled:{id:string;date:string;teacherName:string;reason:string}[]=[];
  for(const d of dates){
   const old=await context(tx,d.date,this.session),newExtra=supplementLessons(entries.filter(e=>e.until>=d.date),this.session).filter(l=>l.day===new Date(d.date+'T12:00:00Z').getUTCDay());
   const allLessons=[...(old.allLessons||old.lessons).filter(l=>!l.supplementary||l.sessionId!==this.session),...newExtra];
   const contexts=new Map<string,Context>(),beforeContexts=new Map<string,Context>();
   for(const a of (old.allAssignments||old.assignments).filter(a=>a.status==='AKTIF')){
    const session=a.sessionId||'pagi';let scoped=contexts.get(session);
    if(!scoped){const original=session===this.session?old:await context(tx,d.date,session);scoped={...original,allLessons,lessons:allLessons.filter(l=>l.sessionId===session),assignments:original.assignments.filter(a=>allLessons.some(l=>l.id===a.lessonId)),allAssignments:(original.allAssignments||original.assignments).filter(a=>allLessons.some(l=>l.id===a.lessonId))};contexts.set(session,scoped);beforeContexts.set(session,original);}
    const lesson=allLessons.find(l=>l.id===a.lessonId);
    const before=beforeContexts.get(session)!,previous=(before.allLessons||before.lessons).find(l=>l.id===a.lessonId);
    const oldReasons=previous?candidateReasons(before,previous,a.teacherId,a.id,undefined,!!a.pkOverride):[];
    const reason=!lesson?(previous?'Pengajaran tambahan dibuang, tamat atau diubah.':''):candidateReasons(scoped,lesson,a.teacherId,a.id,undefined,!!a.pkOverride).filter(r=>!oldReasons.includes(r)).join(' ');
    if(reason)cancelled.push({id:a.id,date:d.date,teacherName:a.teacherName,reason});
   }
  }
  const token=await hash({session:this.session,date,entries,revision:school.revision,cancelled});
  return {entries,date,cancelled,token};
 }
 async preview(raw:Record<string,unknown>,identity:Identity){assert(identity.role==='admin','Jadual tambahan hanya untuk pentadbir.',403);return this.db.transaction(async tx=>{await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');const p=await this.plan(tx,raw);return {token:p.token,entries:p.entries.length,periods:p.entries.reduce((n,e)=>n+e.count,0),cancelled:p.cancelled};});}
 async commit(raw:Record<string,unknown>,identity:Identity){
  assert(identity.role==='admin','Jadual tambahan hanya untuk pentadbir.',403);assert(raw.confirmed===true,'Sahkan pratonton dahulu.');const key=text(raw.key,80);assert(/^[a-f\d-]{36}$/.test(key),'ID permintaan tidak sah.');
  const fingerprint=await hash({session:this.session,raw});
  await this.db.transaction(async tx=>{
   await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
   const receipt=(await tx.query<{actor:string;operation:string;payload_hash:string}>('SELECT actor,operation,payload_hash FROM mutation_receipts WHERE key=$1',[key])).rows[0];
   if(receipt){assert(receipt.actor===identity.email&&receipt.operation==='supplement-save'&&receipt.payload_hash===fingerprint,'ID permintaan sudah digunakan.',409);return;}
   const payload=raw.payload as Record<string,unknown>;assert(payload&&typeof payload==='object','Pratonton tidak sah.');
   const p=await this.plan(tx,payload);assert(raw.token===p.token,'Pratonton berubah. Semak sekali lagi.',409);
   for(const e of p.entries)await tx.query(`INSERT INTO supplementary_entries(id,session_id,teacher_id,day,start_min,end_min,period_count,subject,class_label,room,active_until,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,$12) ON CONFLICT(id) DO NOTHING`,[e.id,this.session,e.teacherId,e.day,e.start,e.end,e.count,e.subject,e.classLabel,e.room,e.until,identity.email]);
   await tx.query('INSERT INTO supplementary_sets(id,session_id,effective_on,entry_ids,created_by) VALUES($1,$2,$3::date,$4::text[],$5)',[crypto.randomUUID(),this.session,p.date,p.entries.map(e=>e.id),identity.email]);
   await materialiseSupplement(tx,this.session);
   if(p.cancelled.length)await tx.query(`UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=ANY($1::text[]) AND status='AKTIF'`,[p.cancelled.map(a=>a.id),identity.email]);
   await tx.query('UPDATE school SET revision=revision+1 WHERE id=1');
   await tx.query(`INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,'supplement-save',$3::date,$4::jsonb)`,[crypto.randomUUID(),identity.email,p.date,JSON.stringify({session:this.session,entries:p.entries.length,cancelledAssignmentIds:p.cancelled.map(a=>a.id)})]);
   await tx.query(`INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date) VALUES($1,$2,'supplement-save',$3,$4::date)`,[key,identity.email,fingerprint,p.date]);
  });return this.list(dateValue((raw.payload as Record<string,unknown>).date),identity);
 }
}
