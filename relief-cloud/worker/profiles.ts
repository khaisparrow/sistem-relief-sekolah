import { assert,dateValue,text,today } from '../shared/domain';
import type { Identity,TeacherRole } from '../shared/model';
import type { Database } from './db';
import { hash } from './service';
export class ProfileService {
 constructor(private db:Database){}
 async list(date:string,identity:Identity){
  assert(identity.role==='admin','Profil guru hanya untuk pentadbir.',403);dateValue(date);
  return this.db.read(async tx=>({date,teachers:(await tx.query(`SELECT t.id,t.name,t.active,COALESCE(r.role,'BIASA') AS role,COALESCE(r.version,0) AS version,r.effective_on::text AS "effectiveOn" FROM teachers t LEFT JOIN LATERAL(SELECT role,version,effective_on FROM teacher_role_history WHERE teacher_id=t.id AND effective_on<=$1::date ORDER BY effective_on DESC LIMIT 1) r ON true ORDER BY t.active DESC,t.name`,[date])).rows}));
 }
 async save(raw:Record<string,unknown>,identity:Identity){
  assert(identity.role==='admin','Profil guru hanya untuk pentadbir.',403);
  const date=dateValue(raw.date),id=text(raw.teacherId,100),role=text(raw.role,20) as TeacherRole,key=text(raw.key,80);
  assert(date>=today(),'Perubahan jawatan bermula hari ini atau selepasnya.');assert(['BIASA','GKMP','KAUNSELOR','PK'].includes(role),'Jawatan tidak sah.');assert(/^[a-f\d-]{36}$/.test(key),'ID permintaan tidak sah.');
  const fingerprint=await hash(raw);
  await this.db.transaction(async tx=>{
   await tx.query('SELECT id FROM school WHERE id=1 FOR UPDATE');
   const receipt=(await tx.query<{actor:string;operation:string;payload_hash:string}>('SELECT actor,operation,payload_hash FROM mutation_receipts WHERE key=$1',[key])).rows[0];
   if(receipt){assert(receipt.actor===identity.email&&receipt.operation==='profile'&&receipt.payload_hash===fingerprint,'ID permintaan sudah digunakan.',409);return;}
   assert((await tx.query('SELECT id FROM teachers WHERE id=$1',[id])).rows[0],'Guru tidak ditemui.');
   const current=(await tx.query<{role:string;version:number;effective:string}>('SELECT role,version,effective_on::text AS effective FROM teacher_role_history WHERE teacher_id=$1 AND effective_on<=$2::date ORDER BY effective_on DESC LIMIT 1',[id,date])).rows[0];
   assert((current?.version||0)===raw.version&&(current?.effective||null)===(raw.effectiveOn||null),'Profil telah berubah. Muat semula sebelum menyimpan.',409);
   await tx.query(`INSERT INTO teacher_role_history(teacher_id,effective_on,role,updated_by) VALUES($1,$2::date,$3,$4) ON CONFLICT(teacher_id,effective_on) DO UPDATE SET role=EXCLUDED.role,version=teacher_role_history.version+1,updated_by=EXCLUDED.updated_by,updated_at=now()`,[id,date,role,identity.email]);
   await tx.query('UPDATE school SET revision=revision+1 WHERE id=1');
   await tx.query('INSERT INTO audit_events(id,actor,action,date,details) VALUES($1,$2,\'profile\',$3::date,$4::jsonb)',[crypto.randomUUID(),identity.email,date,JSON.stringify({teacherId:id,role,previous:current?.role||'BIASA'})]);
   await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date) VALUES($1,$2,\'profile\',$3,$4::date)',[key,identity.email,fingerprint,date]);
  });return this.list(date,identity);
 }
}
