import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../api';
import {ROLE_LABELS,today} from '../../shared/domain';
import type {TeacherRole} from '../../shared/model';
interface Profile {id:string;name:string;active:boolean;role:TeacherRole;version:number;effectiveOn:string|null}
interface Info {date:string;teachers:Profile[]}
export function ProfilePage({onBusy}:{onBusy:(busy:boolean)=>void}){
 const client=useQueryClient(),[date,setDate]=useState(today()),[search,setSearch]=useState(''),[draft,setDraft]=useState<Record<string,TeacherRole>>({}),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const key=['profiles',date],query=useQuery({queryKey:key,queryFn:()=>api<Info>('profiles?date='+date)});
 async function save(t:Profile){setBusy(t.id);onBusy(true);setError('');setNotice('');try{const result=await api<Info>('profiles',{date,teacherId:t.id,role:draft[t.id]||t.role,version:t.version,effectiveOn:t.effectiveOn});client.setQueryData(key,result);setDraft(d=>{const next={...d};delete next[t.id];return next;});void client.invalidateQueries({queryKey:['day']});setNotice(`Profil ${t.name} disimpan mulai ${date}.`);}catch(e){setError((e as Error).message);void query.refetch();}finally{setBusy('');onBusy(false);}}
 return <section className="panel screen-only"><div className="panel-heading"><div><h2>Profil jawatan guru</h2><p className="subtle">Had dikira daripada pengajaran asal sehari merentas kedua-dua sesi. Relief tambahan tidak dimasukkan dalam ambang.</p></div></div>
 <div className="info-banner">Guru biasa: 7 waktu · GKMP: 5 waktu · Kaunselor: 3 waktu. Penolong Kanan hanya melalui pilihan kecemasan pentadbir.</div>
 <p className="subtle">Guru tanpa profil menggunakan kategori Guru biasa. Semak dan tetapkan semua PK, GKMP serta kaunselor sebelum menggunakan cadangan automatik. Import baharu mengekalkan profil apabila identiti guru dipadankan.</p>
 <div className="filter-bar"><label>Tarikh kuat kuasa<input type="date" aria-label="Tarikh kuat kuasa jawatan" value={date} min={today()} disabled={!!busy} onChange={e=>{if(e.target.value){setDate(e.target.value);setDraft({});}}}/></label><input aria-label="Cari profil guru" value={search} placeholder="Cari nama guru…" onChange={e=>setSearch(e.target.value)}/></div>
 {(error||query.error)&&<div className="error-banner" role="alert">{error||query.error?.message}</div>}{notice&&<div className="success-banner" role="status">{notice}</div>}
 {query.isPending?<p>Memuatkan profil…</p>:<div className="table-scroll"><table><thead><tr><th>Nama guru</th><th>Jawatan</th><th>Profil semasa</th><th></th></tr></thead><tbody>{query.data?.teachers.filter(t=>t.name.toLowerCase().includes(search.toLowerCase())).map(t=><tr key={t.id}><td>{t.name}{!t.active&&<small>Tidak aktif dalam edisi terkini</small>}</td><td><select aria-label={`Jawatan ${t.name}`} value={draft[t.id]||t.role} disabled={!!busy} onChange={e=>setDraft(d=>({...d,[t.id]:e.target.value as TeacherRole}))}>{Object.entries(ROLE_LABELS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></td><td>{t.effectiveOn?`Kuat kuasa ${t.effectiveOn}`:'Lalai — belum disahkan'}</td><td><button className="small-button" disabled={!!busy} onClick={()=>void save(t)}>{busy===t.id?'Menyimpan…':'Simpan profil'}</button></td></tr>)}</tbody></table></div>}
 </section>;
}
