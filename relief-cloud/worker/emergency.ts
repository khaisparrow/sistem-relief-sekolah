import {assert,availability,clock,dateValue,dayView,minutes,prepareAbsences,revision,sameSchedule,text} from '../shared/domain';
import type {AbsenceInput,Context,DayView,EmergencyPreview,EmergencyResult,Identity} from '../shared/model';
import {context,type Database,type SqlClient} from './db';
import {hash} from './service';
export class EmergencyService{
 constructor(private db:Database,private schoolName?:string,private sessionId='pagi'){}
 private async load(tx:SqlClient,date:string){const c=await context(tx,date,this.sessionId);if(this.schoolName)c.schoolName=this.schoolName;return c;}
 private async plan(c:Context,entry:AbsenceInput){
  assert(entry&&typeof entry==='object','Butiran kecemasan tidak sah.');
  const existing=c.absences.find(a=>a.teacherId===entry.teacherId&&a.status==='AKTIF');
  const start=Math.min(minutes(entry.start),existing?.start??1439),end=Math.max(minutes(entry.end),existing?.end??0);
  assert(minutes(entry.start)<minutes(entry.end),'Masa tamat mesti selepas masa mula.');
  const input={...entry,start:clock(start),end:clock(end),reason:entry.reason||existing?.reason||''};
  const relaxed={...c,absences:c.absences.filter(a=>a.id!==existing?.id),assignments:c.assignments.filter(a=>a.teacherId!==entry.teacherId),allAssignments:(c.allAssignments||c.assignments).filter(a=>a.teacherId!==entry.teacherId)};
  const absence=prepareAbsences(relaxed,[input],'preview')[0];absence.sessionId=c.sessionId||'pagi';
  const index=availability(c),affected=(c.allAssignments||c.assignments).filter(a=>a.status==='AKTIF'&&a.teacherId===entry.teacherId).filter(a=>{const l=index.byId.get(a.lessonId);return !l||index.absenceOverlaps(absence,l);}).map(a=>{const l=index.byId.get(a.lessonId);return {id:a.id,lessonId:a.lessonId,sessionId:a.sessionId||'pagi',teacherName:a.teacherName,classLabel:l?.classLabel||'Rujukan perlu disemak',subject:l?.subject||'',start:l?.start??0,end:l?.end??0};});
  const newLessons=dayView({...c,absences:[...c.absences.filter(a=>a.id!==existing?.id),absence]}).tasks.filter(t=>(t.teacherIds||[t.teacherId]).includes(entry.teacherId)&&!t.assignment);
  const token=await hash({revision:revision(c),session:this.sessionId,input,existing:existing?.id,affected,newLessons});
  const preview:EmergencyPreview={token,revision:revision(c),teacherName:absence.teacherName,existingAbsence:!!existing,start:clock(start),end:clock(end),newLessons,affected};
  return {preview,absence,existing};
 }
 preview(raw:Record<string,unknown>){const date=dateValue(raw.date);return this.db.transaction(async tx=>{await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');const c=await this.load(tx,date);sameSchedule(c,raw.scheduleId);return (await this.plan(c,raw.entry as AbsenceInput)).preview;});}
 async commit(raw:Record<string,unknown>,identity:Identity):Promise<{day:DayView;emergency:EmergencyResult;replay?:boolean}>{
  const date=dateValue(raw.date),key=text(raw.key,80);assert(/^[a-f\d-]{36}$/.test(key)&&raw.confirmed===true,'Sahkan perubahan kecemasan.');const fingerprint=await hash({session:this.sessionId,raw});
  return this.db.transaction(async tx=>{
   await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
   const receipt=(await tx.query<{actor:string;operation:string;payload_hash:string;result_json:{emergency:EmergencyResult}}>('SELECT actor,operation,payload_hash,result_json FROM mutation_receipts WHERE key=$1',[key])).rows[0];
   if(receipt){assert(receipt.actor===identity.email&&receipt.operation==='emergency'&&receipt.payload_hash===fingerprint,'ID permintaan sudah digunakan.',409);return {day:dayView(await this.load(tx,date)),...receipt.result_json,replay:true};}
   const c=await this.load(tx,date);sameSchedule(c,raw.scheduleId);const plan=await this.plan(c,raw.entry as AbsenceInput);assert(plan.preview.token===raw.token,'Data berubah. Semak semula pratonton kecemasan.',409);
   const ids=plan.preview.affected.map(a=>a.id);
   if(ids.length)await tx.query("UPDATE assignments SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=ANY($1::text[]) AND status='AKTIF'",[ids,identity.email]);
   if(plan.existing)await tx.query("UPDATE session_absences SET status='BATAL',updated_by=$2,updated_at=now() WHERE id=$1",[plan.existing.id,identity.email]);
   const a=plan.absence;
   await tx.query('INSERT INTO session_absences(id,date,session_id,teacher_id,teacher_name,start_min,end_min,reason,created_by,updated_by) VALUES($1,$2::date,$3,$4,$5,$6,$7,$8,$9,$9)',[a.id,date,this.sessionId,a.teacherId,a.teacherName,a.start,a.end,a.reason,identity.email]);
   const emergency:EmergencyResult={absenceId:a.id,cancelledAssignmentIds:ids,pendingLessonIds:[...new Set([...plan.preview.newLessons.map(l=>l.id),...plan.preview.affected.filter(x=>x.sessionId===this.sessionId).map(x=>x.lessonId)])],affectedSessions:[...new Set([this.sessionId,...plan.preview.affected.map(x=>x.sessionId)])]};
   await tx.query('INSERT INTO daily_revisions(date,revision) VALUES($1::date,1) ON CONFLICT(date) DO UPDATE SET revision=daily_revisions.revision+1',[date]);
   await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,\'emergency\',$3::date,$4::jsonb)',[crypto.randomUUID(),identity.email,date,JSON.stringify({...emergency,requestId:key,session:this.sessionId,previousAbsenceId:plan.existing?.id})]);
   await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date,result_json) VALUES($1,$2,\'emergency\',$3,$4::date,$5::jsonb)',[key,identity.email,fingerprint,date,JSON.stringify({emergency})]);
   return {day:dayView(await this.load(tx,date)),emergency};
  });
 }
}
