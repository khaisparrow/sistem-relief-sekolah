import { assert, text, today } from '../shared/domain';
import type { Identity } from '../shared/model';
import type { Database } from './db';

export const emailList=(value='')=>[...new Set(value.split(',').map(v=>v.trim().toLowerCase()).filter(Boolean))];
export function validEmail(value:unknown) {
  const email=text(value,254).toLowerCase();
  assert(/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email),'Alamat e-mel tidak sah.');
  return email;
}
interface AccessEnv { ADMIN_EMAILS?:string; ALLOWED_EMAILS?:string }
export class AccessService {
  private ready=false;
  constructor(private db:Database,private env:AccessEnv){}
  admins(){return emailList(this.env.ADMIN_EMAILS);}
  async initialize(){
    if(this.ready)return;
    const state=await this.db.read(tx=>tx.query<{initialized:boolean}>('SELECT initialized FROM app_access_state WHERE id=1'));
    assert(state.rows[0],'Jalankan migrasi akses AJK dahulu.',503);
    if(!state.rows[0].initialized)await this.db.transaction(async tx=>{
      const locked=await tx.query<{initialized:boolean}>('SELECT initialized FROM app_access_state WHERE id=1 FOR UPDATE');
      if(locked.rows[0].initialized)return;
      const seed=emailList(this.env.ALLOWED_EMAILS).filter(e=>!this.admins().includes(e));
      if(seed.length)await tx.query(`INSERT INTO coordinator_access(email,created_by,updated_by)
        SELECT value,'bootstrap','bootstrap' FROM jsonb_array_elements_text($1::jsonb) ON CONFLICT DO NOTHING`,[JSON.stringify(seed)]);
      await tx.query('UPDATE app_access_state SET initialized=true WHERE id=1');
    });
    this.ready=true;
  }
  async allowed(email:string){
    if(this.admins().includes(email))return true;
    const result=await this.db.read(tx=>tx.query<{initialized:boolean;active:boolean}>(`SELECT s.initialized,COALESCE(a.active,false) AS active FROM app_access_state s LEFT JOIN coordinator_access a ON a.email=$1 WHERE s.id=1`,[email]));
    assert(result.rows[0],'Jalankan migrasi akses AJK dahulu.',503);
    if(result.rows[0].initialized)return result.rows[0].active;
    await this.initialize();
    return this.db.read(async tx=>(await tx.query<{active:boolean}>('SELECT active FROM coordinator_access WHERE email=$1',[email])).rows[0]?.active===true);
  }
  async list(identity:Identity){
    assert(identity.role==='admin','Pengurusan AJK hanya untuk pentadbir.',403);
    await this.initialize();
    const rows=await this.db.read(tx=>tx.query<{email:string;active:boolean;version:number;updatedAt:string;updatedBy:string}>(`SELECT email,active,version,updated_at::text AS "updatedAt",updated_by AS "updatedBy" FROM coordinator_access ORDER BY active DESC,email`));
    return {admins:this.admins(),members:rows.rows.filter(r=>!this.admins().includes(r.email))};
  }
  async change(action:string,raw:Record<string,unknown>,identity:Identity){
    assert(identity.role==='admin','Pengurusan AJK hanya untuk pentadbir.',403);
    assert(action==='add'||action==='remove','Tindakan akses tidak sah.');
    const email=validEmail(raw.email),key=text(raw.key,80);
    assert(/^[a-f\d-]{36}$/.test(key),'ID permintaan tidak sah.');
    assert(!this.admins().includes(email),'Akaun pentadbir tidak boleh diubah melalui menu AJK.',403);
    await this.initialize();
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify({action,email,version:raw.version})));
    const fingerprint=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    await this.db.transaction(async tx=>{
      await tx.query('SELECT id FROM app_access_state WHERE id=1 FOR UPDATE');
      const receipt=(await tx.query<{actor:string;operation:string;payload_hash:string}>('SELECT actor,operation,payload_hash FROM mutation_receipts WHERE key=$1',[key])).rows[0];
      if(receipt){assert(receipt.actor===identity.email&&receipt.operation==='access-'+action&&receipt.payload_hash===fingerprint,'ID permintaan sudah digunakan.',409);return;}
      const existing=(await tx.query<{active:boolean;version:number}>('SELECT active,version FROM coordinator_access WHERE email=$1',[email])).rows[0];
      if(action==='add'){
        assert(!existing?.active,'E-mel ini sudah mempunyai akses AJK.',409);
        if(existing)await tx.query('UPDATE coordinator_access SET active=true,version=version+1,updated_by=$2,updated_at=now() WHERE email=$1',[email,identity.email]);
        else await tx.query('INSERT INTO coordinator_access(email,created_by,updated_by) VALUES($1,$2,$2)',[email,identity.email]);
      }else{
        assert(existing?.active&&existing.version===raw.version,'Senarai akses berubah. Muat semula sebelum membuang e-mel.',409);
        await tx.query('UPDATE coordinator_access SET active=false,version=version+1,updated_by=$2,updated_at=now() WHERE email=$1',[email,identity.email]);
      }
      await tx.query('INSERT INTO audit_events(id,actor,action,details) VALUES($1,$2,$3,$4::jsonb)',[crypto.randomUUID(),identity.email,'access-'+action,JSON.stringify({email,requestId:key})]);
      await tx.query('INSERT INTO mutation_receipts(key,actor,operation,payload_hash,date) VALUES($1,$2,$3,$4,$5::date)',[key,identity.email,'access-'+action,fingerprint,today()]);
    });
    return this.list(identity);
  }
}
