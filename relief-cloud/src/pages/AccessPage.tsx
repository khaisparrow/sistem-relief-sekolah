import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MailPlus, RefreshCw, ShieldCheck, Trash2, UsersRound } from 'lucide-react';
import { api } from '../api';

interface Member { email:string; active:boolean; version:number; updatedAt:string; updatedBy:string }
interface AccessList { admins:string[]; members:Member[] }
export function AccessPage({email:actor,onBusy}:{email:string;onBusy:(value:boolean)=>void}){
  const client=useQueryClient(),key=['access',actor];
  const query=useQuery({queryKey:key,queryFn:()=>api<AccessList>('access'),refetchOnWindowFocus:true});
  const [email,setEmail]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  async function change(action:'add'|'remove',address:string,version?:number){
    if(action==='remove'&&!confirm(`Buang akses AJK untuk ${address}? E-mel ini tidak lagi boleh menggunakan sistem relief. Rekod relief terdahulu dikekalkan.`))return;
    setBusy(address);onBusy(true);setError('');setNotice('');
    try{
      const result=await api<AccessList>('access/'+action,{email:address,version});
      client.setQueryData(key,result);if(action==='add')setEmail('');
      setNotice(action==='add'?`Akses AJK untuk ${address} telah ditambah. Pengguna boleh log masuk dengan kod e-mel.`:`Akses AJK untuk ${address} telah dibuang.`);
    }catch(e){setError((e as Error).message);void query.refetch();}finally{setBusy('');onBusy(false);}
  }
  function submit(event:FormEvent){event.preventDefault();if(!busy)void change('add',email.trim().toLowerCase());}
  const active=query.data?.members.filter(m=>m.active)||[],removed=query.data?.members.filter(m=>!m.active)||[];
  return <section className="panel screen-only access-panel"><div className="panel-heading"><div><h2>Pengurusan AJK relief</h2><p className="subtle">Tambah e-mel petugas yang dibenarkan mengurus relief sekolah.</p></div><UsersRound size={25}/></div>
    {(error||query.error)&&<div className="error-banner" role="alert">{error||query.error?.message}</div>}{notice&&<div className="success-banner" role="status">{notice}</div>}
    <form className="access-form" onSubmit={submit}><label>E-mel AJK<input aria-label="E-mel AJK" type="email" autoComplete="off" maxLength={254} required value={email} disabled={!!busy||!query.data} onChange={e=>setEmail(e.target.value)} placeholder="nama@gmail.com"/></label><button className="primary" type="submit" disabled={!!busy||!query.data||!email.trim()}><MailPlus size={18}/>{busy&&busy===email.trim().toLowerCase()?'Menyimpan…':'Tambah AJK'}</button></form>
    <div className="panel-heading"><h3>AJK yang dibenarkan · {active.length}</h3><button className="icon-button" aria-label="Muat semula senarai AJK" disabled={!!busy||query.isFetching} onClick={()=>void query.refetch()}><RefreshCw size={17}/></button></div>
    {query.isPending?<p role="status">Memuatkan senarai AJK…</p>:active.length?<div className="table-scroll"><table><thead><tr><th>E-mel</th><th>Akses</th><th></th></tr></thead><tbody>{active.map(member=><tr key={member.email}><td className="access-email">{member.email}</td><td>AJK relief</td><td><button className="danger-quiet" disabled={!!busy} onClick={()=>void change('remove',member.email,member.version)} aria-label={`Buang akses ${member.email}`}><Trash2 size={15}/>{busy===member.email?'Menyimpan…':'Buang akses'}</button></td></tr>)}</tbody></table></div>:query.data&&<p className="empty-small">Belum ada AJK. Tambah e-mel petugas melalui borang di atas.</p>}
    <div className="access-admins"><h3><ShieldCheck size={17}/>Pentadbir</h3>{query.data?.admins.map(email=><p className="access-email" key={email}>{email}</p>)}<p className="subtle">Akaun pentadbir dilindungi dan tidak boleh dibuang melalui menu ini.</p></div>
    {removed.length>0&&<details><summary>E-mel yang telah dibuang · {removed.length}</summary><ul>{removed.map(member=><li className="access-email" key={member.email}>{member.email}</li>)}</ul><p className="subtle">Masukkan semula e-mel dalam borang jika akses perlu diaktifkan kembali.</p></details>}
    <p className="subtle">AJK menggunakan pautan aplikasi yang sama dan kod OTP melalui e-mel sendiri. Mereka boleh merekod ketidakhadiran dan mengurus relief; import jadual dan pengurusan AJK hanya untuk pentadbir.</p>
  </section>;
}
