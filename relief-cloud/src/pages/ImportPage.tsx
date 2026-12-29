import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, FileSpreadsheet, FileUp, ShieldCheck } from 'lucide-react';
import type { ImportData, ImportRequest, Teacher } from '../../shared/model';
import { nameKey, today } from '../../shared/domain';
import { api,currentSession } from '../api';
import { parseTimetable } from '../import-file';

interface Info { teachers:Teacher[]; schedules:{id:string;label:string;effectiveOn:string;importedAt:string;createdBy:string}[];today:string }
interface Preview {token:string;teachers:number;lessons:number;newTeachers:number;matched:number;inactive:Teacher[];cancelled:{id:string;date:string;reason:string}[];retained:number}
export function ImportPage({onBusy,onComplete}:{onBusy:(value:boolean)=>void;onComplete:(date:string)=>void}) {
  const client=useQueryClient();
  const info=useQuery({queryKey:['import-info',currentSession()],queryFn:()=>api<Info>('import')});
  const [data,setData]=useState<ImportData|null>(null),[mapping,setMapping]=useState<Record<string,string>>({});
  const [label,setLabel]=useState(''),[effectiveOn,setEffectiveOn]=useState(today()),[fileName,setFileName]=useState('');
  const [preview,setPreview]=useState<Preview|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState('');
  const [error,setError]=useState(''),[success,setSuccess]=useState('');
  const fileGeneration=useRef(0);
  useEffect(()=>{onBusy(!!busy);return()=>onBusy(false);},[busy,onBusy]);
  function invalidate(){setPreview(null);setConfirmed(false);setSuccess('');}
  function payload():ImportRequest {return {data:data!,mapping,label,effectiveOn};}
  async function fileChanged(file?:File) {
    const generation=++fileGeneration.current;
    invalidate();setData(null);setMapping({});setError('');setFileName(file?.name||'');
    if(!file)return;
    setBusy('file');
    try {
      const parsed=await parseTimetable(file);
      if(generation!==fileGeneration.current)return;
      const map:Record<string,string>={};
      for(const t of parsed.teachers){const matches=info.data?.teachers.filter(r=>nameKey(r.name)===nameKey(t.name))||[];map[t.sourceId]=matches.length===1?matches[0].id:!info.data?.schedules.length?'NEW':'';}
      setMapping(map);setData(parsed);setLabel(file.name.replace(/\.[^.]+$/,''));
    }catch(e){if(generation===fileGeneration.current)setError((e as Error).message);}finally{if(generation===fileGeneration.current)setBusy('');}
  }
  async function inspect() {
    setError('');setBusy('preview');setConfirmed(false);
    try {setPreview(await api<Preview>('import/preview',{payload:payload()}));}catch(e){setPreview(null);setError((e as Error).message);}finally{setBusy('');}
  }
  async function commit() {
    if(!preview||!confirmed)return;
    setBusy('commit');setError('');
    try {
      const result=await api<{teachers:number;lessons:number;replay?:boolean}>('import/commit',{payload:payload(),token:preview.token});
      setSuccess(result.replay?'Import ini sudah disimpan.':`Import berjaya · ${result.teachers} guru dan ${result.lessons} waktu.`);
      setPreview(null);setConfirmed(false);setData(null);
      await client.invalidateQueries({queryKey:['import-info',currentSession()]});await client.invalidateQueries({queryKey:['day']});
    }catch(e){setError((e as Error).message);}finally{setBusy('');}
  }
  return <div className="import-layout screen-only">
    <section className="panel"><div className="panel-heading"><div><h2>Jadual sesi {currentSession()}</h2><p className="subtle">Import penuh daripada JadualPDF. Padankan identiti guru sebelum menggantikan edisi semasa.</p></div><FileSpreadsheet size={25}/></div>
      {info.error&&<div className="error-banner" role="alert">{info.error.message}</div>}
      {error&&<div className="error-banner" role="alert">{error}</div>}
      {success&&<div className="success-banner" role="status">{success}<button onClick={()=>onComplete(effectiveOn)} className="text-button">Buka relief terkini</button></div>}
      <fieldset disabled={!!busy||!info.data}><label className="file-drop"><FileUp size={28}/><strong>{fileName||'Pilih fail jadual'}</strong><span>CSV, Excel (.xlsx) atau JSON · Maksimum 5 MB</span><input type="file" accept=".csv,.xlsx,.json" aria-label="Fail jadual" onChange={e=>void fileChanged(e.target.files?.[0])}/></label>
      <div className="two-fields"><label>Nama edisi<input value={label} maxLength={150} placeholder="Contoh: Jadual Jilid 6" onChange={e=>{setLabel(e.target.value);invalidate();}}/></label><label>Tarikh kuat kuasa<input type="date" value={effectiveOn} min={info.data?.schedules[0]?.effectiveOn&&info.data.schedules[0].effectiveOn>today()?info.data.schedules[0].effectiveOn:today()} onChange={e=>{setEffectiveOn(e.target.value);invalidate();}}/></label></div>
      {data&&<><div className="import-summary"><strong>{data.teachers.length} guru</strong><strong>{data.rows.length} waktu</strong><span>Semak padanan di bawah</span></div><div className="table-scroll mapping-scroll"><table><thead><tr><th>Nama dalam fail</th><th>Padanan dalam sistem</th></tr></thead><tbody>{data.teachers.map(t=><tr key={t.sourceId}><td>{t.name}<small>{t.sourceId}</small></td><td><select aria-label={`Padanan ${t.name}`} value={mapping[t.sourceId]||''} onChange={e=>{setMapping(m=>({...m,[t.sourceId]:e.target.value}));invalidate();}}><option value="">Pilih padanan</option><option value="NEW">Guru baharu</option>{info.data?.teachers.map(r=><option key={r.id} value={r.id}>{r.name}{r.active===false?' (tidak aktif)':''}</option>)}</select></td></tr>)}</tbody></table></div>
      <button className="primary" disabled={!label||data.teachers.some(t=>!mapping[t.sourceId])} onClick={()=>void inspect()}><ShieldCheck size={17}/>{busy==='preview'?'Menyemak…':'Semak import'}</button></>}
      </fieldset>
      {preview&&<div className="import-preview"><h3>Pratonton perubahan</h3><div className="import-summary"><strong>{preview.teachers} guru</strong><strong>{preview.lessons} waktu</strong><span>{preview.matched} dipadankan · {preview.newTeachers} baharu</span></div><p>{preview.retained} relief dikekalkan · {preview.cancelled.length} relief akan dibatalkan · {preview.inactive.length} guru menjadi tidak aktif.</p>
        {preview.inactive.length>0&&<details><summary>Guru yang tidak lagi dalam jadual baharu</summary><ul>{preview.inactive.map(t=><li key={t.id}>{t.name}</li>)}</ul></details>}
        {preview.cancelled.length>0&&<details><summary>Relief yang perlu ditetapkan semula</summary><ul>{preview.cancelled.map(a=><li key={a.id}>{a.date} · {a.reason}</li>)}</ul></details>}
        <label className="check-row confirm-row"><input type="checkbox" checked={confirmed} disabled={!!busy} onChange={e=>setConfirmed(e.target.checked)}/>Saya sudah menyemak padanan dan bersetuju menggantikan jadual penuh sesi {currentSession()} serta pembatalan yang disenaraikan.</label>
        <button className="primary" disabled={!confirmed||!!busy} onClick={()=>void commit()}><CheckCheck size={17}/>{busy==='commit'?'Menyimpan…':'Sahkan import jadual'}</button>
      </div>}
    </section>
    <aside className="panel"><h2>Sejarah edisi</h2><p className="subtle">Jadual bagi tarikh terdahulu boleh dirujuk semula.</p>{info.data?.schedules.map(s=><div key={s.id} className="version-entry"><strong>{s.label}</strong><span>Kuat kuasa {s.effectiveOn}</span><small>{s.createdBy}</small></div>)}{!info.data?.schedules.length&&<p className="empty-small">Belum ada import.</p>}</aside>
  </div>;
}
