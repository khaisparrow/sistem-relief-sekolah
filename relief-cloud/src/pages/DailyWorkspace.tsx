import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCheck, Clock3, FileUp, Plus, Printer, Search, Sparkles, Trash2, UsersRound, X } from 'lucide-react';
import type { AbsenceInput, Choice, DayView, Proposal, Task } from '../../shared/model';
import { REASONS } from '../../shared/model';
import { clock, weekday } from '../../shared/domain';
import { api, type Me, type MutationResult } from '../api';
import { PrintView } from '../components/PrintView';

type QueueEntry = AbsenceInput & { name: string };
interface Props { day: DayView; date: string; tab:'relief'|'summary'|'absences'; me:Me; onBusy:(busy:boolean)=>void; onImport:()=>void; onLatest:()=>void }
function readDraft(key:string): {queue:QueueEntry[];proposal:Proposal|null} {
  try { const value=JSON.parse(sessionStorage.getItem(key)||'null'); if(value&&Array.isArray(value.queue))return value; } catch { /* A damaged draft can be rebuilt from saved records. */ }
  return {queue:[],proposal:null};
}
export function DailyWorkspace({day,date,tab,me,onBusy,onImport,onLatest}:Props) {
  const client=useQueryClient(), draftKey=`relief-draft:${me.email}:${date}`;
  const [draft,setDraft]=useState(()=>readDraft(draftKey));
  const [selected,setSelected]=useState<string[]>([]),[reason,setReason]=useState(''),[extra,setExtra]=useState('');
  const [partial,setPartial]=useState(false),[start,setStart]=useState('07:30'),[end,setEnd]=useState('14:50');
  const [teacherSearch,setTeacherSearch]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState('');
  const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);
  const [manual,setManual]=useState<Task|null>(null),[manualTeacher,setManualTeacher]=useState(''),[manualNote,setManualNote]=useState('');
  const modalRef=useRef<HTMLElement>(null), busyRef=useRef(busy);busyRef.current=busy;
  const [summarySearch,setSummarySearch]=useState(''),[absenceSearch,setAbsenceSearch]=useState('');
  const queue=draft.queue, proposal=draft.proposal;
  useEffect(()=>{sessionStorage.setItem(draftKey,JSON.stringify(draft));},[draftKey,draft]);
  useEffect(()=>{onBusy(!!busy);return()=>onBusy(false);},[busy,onBusy]);
  useEffect(()=>{setConfirmed(false);},[day.revision]);
  useEffect(()=>{
    if(!manual)return;
    const previous=document.activeElement as HTMLElement|null, element=modalRef.current!;
    const focusable=()=>Array.from(element.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]'));
    focusable()[0]?.focus();
    const handler=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!busyRef.current)setManual(null);if(event.key==='Tab'){const items=focusable(),first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}};
    element.addEventListener('keydown',handler);return()=>{element.removeEventListener('keydown',handler);previous?.focus();};
  },[manual]);
  useEffect(()=>{
    const handler=(event:BeforeUnloadEvent)=>{if(queue.length||proposal?.choices.length){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);
  },[queue.length,proposal]);
  const candidates=useQuery({queryKey:['candidates',date,manual?.id,day.revision],queryFn:()=>api<{revision:string;candidates:{id:string;name:string;reasons:string[];count:number}[]}>(`candidates?date=${date}&lessonId=${encodeURIComponent(manual!.id)}`),enabled:!!manual});
  function updateDay(result:MutationResult) {
    client.setQueryData(['day',date,me.email],result.day);
    client.setQueryData(['revision',date,me.email],{revision:result.day.revision});
  }
  async function perform(action:string,body:object,success:()=>void,notice:string) {
    setError('');setMessage('');setBusy(action);
    try {const result=await api<MutationResult>(action,body);updateDay(result);success();setMessage(notice);}
    catch(e){setError((e as Error).message);void client.invalidateQueries({queryKey:['day',date]});}
    finally{setBusy('');}
  }
  function addQueue() {
    setError('');
    const joined=[reason,extra.trim()].filter(Boolean).join(' — ');
    if(!selected.length){setError('Tandakan sekurang-kurangnya seorang guru.');return;}
    if(joined.length>300){setError('Gabungan sebab dan catatan melebihi 300 aksara.');return;}
    if(partial&&(!start||!end||start>=end)){setError('Semak masa mula dan tamat.');return;}
    const entries=selected.flatMap(id=>{
      const t=day.teachers.find(t=>t.id===id);
      return t&&!queue.some(a=>a.teacherId===id)&&!day.absences.some(a=>a.teacherId===id)?[{teacherId:id,name:t.name,start:partial?start:'00:00',end:partial?end:'23:59',reason:joined}]:[];
    });
    setDraft(d=>({...d,queue:[...d.queue,...entries]}));setSelected([]);
  }
  async function generate() {
    if(proposal?.choices.length&&!confirm('Gantikan cadangan yang belum disimpan?'))return;
    setBusy('suggest');setError('');setMessage('');
    try {const p=await api<Proposal>('suggest',{date});setDraft(d=>({...d,proposal:p}));setConfirmed(false);if(!p.choices.length)setMessage('Semua waktu telah ditetapkan atau tiada waktu relief.');}
    catch(e){setError((e as Error).message);}finally{setBusy('');}
  }
  function reset() {
    const count=day.stats.activeAssignments;
    if(!confirm(`Reset ${count} penetapan pada ${date}? Penetapan menjadi BATAL dan rekod ketidakhadiran kekal.`))return;
    void perform('reset',{date,revision:day.revision,confirmed:true,count},()=>setDraft(d=>({...d,proposal:null})),'Penetapan ditandakan BATAL. Cadangan baharu boleh dijana.');
  }
  const eligible=day.teachers.filter(t=>!day.absences.some(a=>a.teacherId===t.id)&&!queue.some(a=>a.teacherId===t.id));
  const filteredTeachers=eligible.filter(t=>t.name.toLowerCase().includes(teacherSearch.toLowerCase()));
  const filteredTasks=day.tasks.filter(t=>(!status||t.status===status)&&`${t.original} ${t.classLabel} ${t.subject} ${t.assignment?.teacherName??''}`.toLowerCase().includes(search.toLowerCase()));
  const pending=day.stats.pending;
  return <>
    <div className="screen-only">
      {day.latestSchedule&&day.date<day.latestSchedule.effectiveOn&&<div className="warning-banner">Jadual bagi tarikh ini ialah {day.schedule?.label||'belum tersedia'}. Edisi terkini bermula {day.latestSchedule.effectiveOn}.<button className="text-button" disabled={!!busy} onClick={onLatest}>Buka jadual terkini</button></div>}
      <div className="stats-grid"><Stat label="Guru tidak hadir" value={day.stats.absent} icon={<UsersRound size={20}/>}/><Stat label="Waktu perlu diganti" value={day.stats.total} icon={<Clock3 size={20}/>}/><Stat label="Sudah ditetapkan" value={day.stats.assigned} icon={<CheckCheck size={20}/>}/><Stat label="Belum ditetapkan" value={pending} warning={pending>0} icon={<CalendarIcon/>}/></div>
      <div className="source-line"><span>{day.schedule?.label||'Jadual belum diimport'}</span><span>{day.teachers.length} guru aktif</span>{day.schedule&&<span>Kuat kuasa {day.schedule.effectiveOn}</span>}</div>
      {error&&<div role="alert" className="error-banner">{error}<button className="icon-button" aria-label="Tutup ralat" onClick={()=>setError('')}><X size={16}/></button></div>}
      {message&&<div role="status" className="success-banner">{message}<button className="icon-button" aria-label="Tutup makluman" onClick={()=>setMessage('')}><X size={16}/></button></div>}
      {!day.schedule&&<section className="empty-panel"><FileUp size={32}/><h2>Sediakan jadual sekolah</h2><p>{me.role==='admin'?'Import fail CSV, Excel atau JSON daripada JadualPDF untuk memulakan relief.':'Pentadbir perlu mengimport jadual sekolah dahulu.'}</p>{me.role==='admin'&&<button className="primary" onClick={onImport}>Import jadual</button>}</section>}
      {tab==='relief'&&day.schedule&&<div className="daily-grid">
        <aside className="panel absence-editor"><div className="panel-heading"><h2>Rekod ketidakhadiran</h2><span className="subtle">{date}</span></div>
          <fieldset disabled={!!busy}><label>Sebab ketidakhadiran<select aria-label="Sebab ketidakhadiran" value={reason} onChange={e=>setReason(e.target.value)}><option value="">Pilih sebab</option>{REASONS.map(r=><option key={r}>{r}</option>)}</select></label>
          <label>Sebab lain / catatan<input aria-label="Sebab lain" value={extra} maxLength={300} onChange={e=>setExtra(e.target.value)} placeholder="Jika tiada dalam pilihan"/></label>
          <label>Tempoh<select aria-label="Tempoh" value={partial?'partial':'all'} onChange={e=>setPartial(e.target.value==='partial')}><option value="all">Sepanjang hari</option><option value="partial">Sebahagian hari</option></select></label>
          {partial&&<div className="two-fields"><label>Mula<input type="time" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Tamat<input type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>}
          <label>Pilih guru<span className="input-icon"><Search size={16}/><input aria-label="Cari guru untuk ketidakhadiran" value={teacherSearch} onChange={e=>setTeacherSearch(e.target.value)} placeholder="Cari nama guru…"/></span></label>
          <div className="teacher-picker">{filteredTeachers.map(t=><label className="check-row" key={t.id}><input type="checkbox" checked={selected.includes(t.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,t.id]:s.filter(id=>id!==t.id))}/><span>{t.name}</span></label>)}{!filteredTeachers.length&&<p className="empty-small">Tiada guru sepadan.</p>}</div>
          <button className="secondary full" onClick={addQueue} disabled={!selected.length}><Plus size={16}/>Tambah {selected.length||''} ke senarai</button></fieldset>
          {!!queue.length&&<div className="queue-section"><div className="panel-heading"><h3>Semak sebelum simpan</h3><span className="count-badge">{queue.length}</span></div><fieldset disabled={!!busy}><div className="queue-scroll">{queue.map((a,i)=><div key={a.teacherId} className="queue-row"><div className="row-between"><strong>{a.name}</strong><button className="icon-button" aria-label={`Buang ${a.name}`} onClick={()=>setDraft(d=>({...d,queue:d.queue.filter((_,j)=>j!==i)}))}><X size={15}/></button></div><input aria-label={`Sebab ${a.name}`} value={a.reason} maxLength={300} onChange={e=>setDraft(d=>({...d,queue:d.queue.map((q,j)=>j===i?{...q,reason:e.target.value}:q)}))}/><div className="two-fields"><input aria-label={`Mula ${a.name}`} type="time" value={a.start} onChange={e=>setDraft(d=>({...d,queue:d.queue.map((q,j)=>j===i?{...q,start:e.target.value}:q)}))}/><input aria-label={`Tamat ${a.name}`} type="time" value={a.end} onChange={e=>setDraft(d=>({...d,queue:d.queue.map((q,j)=>j===i?{...q,end:e.target.value}:q)}))}/></div></div>)}</div>
          <button className="primary full" onClick={()=>void perform('absences',{date,scheduleId:day.schedule!.id,entries:queue.map(({name:_,...a})=>a)},()=>setDraft(d=>({...d,queue:[]})),`${queue.length} ketidakhadiran disimpan.`)}>{busy==='absences'?'Menyimpan…':`Simpan ${queue.length} ketidakhadiran`}</button></fieldset></div>}
        </aside>
        <section className="panel relief-panel"><div className="panel-heading"><div><h2>Penetapan relief</h2><p className="subtle">Semak calon dan agihkan waktu secara berkumpulan.</p></div><button className="icon-button" aria-label="Cetak jadual" onClick={()=>window.print()}><Printer size={19}/></button></div>
          <div className="action-bar"><button className="primary" disabled={!!busy||!pending} onClick={()=>void generate()}><Sparkles size={17}/>{busy==='suggest'?'Menyusun cadangan…':'Cadangkan guru ganti'}</button><button className="danger-quiet" disabled={!!busy||!day.stats.activeAssignments} onClick={reset}>Reset penetapan</button></div>
          {proposal&&proposal.choices.length>0&&<section className="proposal-box"><div className="panel-heading"><h3>Semak cadangan</h3><button className="text-button" disabled={!!busy} onClick={()=>{if(confirm('Buang draf cadangan?'))setDraft(d=>({...d,proposal:null}));}}>Buang cadangan</button></div>
            {proposal.revision!==day.revision&&<p className="inline-warning">Data telah berubah. Draf dikekalkan. Semak pilihan atau jana semula cadangan.</p>}
            <p className="subtle">Diutamakan mengikut jumlah relief harian, kemudian waktu pengajaran asal. Semak tugas luar jadual sebelum simpan.</p>
            <fieldset disabled={!!busy}><div className="table-scroll proposal-scroll"><table><thead><tr><th>Waktu / kelas</th><th>Guru ganti</th><th>Catatan</th></tr></thead><tbody>{proposal.choices.map((choice,i)=>{
              const task=day.tasks.find(t=>t.id===choice.lessonId);
              return <tr key={choice.lessonId}><td><strong>{task?.classLabel||choice.lessonId}</strong><small>{task?`${clock(task.start)}–${clock(task.end)} · ${task.subject}`:'Waktu telah berubah'}</small></td><td><select aria-label={`Cadangan ${choice.lessonId}`} value={choice.teacherId} onChange={e=>{setConfirmed(false);setDraft(d=>({...d,proposal:d.proposal?{...d.proposal,choices:d.proposal.choices.map((x,j)=>j===i?{...x,teacherId:e.target.value}:x)}:null}));}}><option value="">Belum ditetapkan</option>{day.teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></td><td><input aria-label={`Catatan ${choice.lessonId}`} maxLength={500} value={choice.note} onChange={e=>{setConfirmed(false);setDraft(d=>({...d,proposal:d.proposal?{...d.proposal,choices:d.proposal.choices.map((x,j)=>j===i?{...x,note:e.target.value}:x)}:null}));}}/></td></tr>;
            })}</tbody></table></div><label className="check-row confirm-row"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Saya sudah menyemak pilihan guru ganti.</label>
            <button className="primary" disabled={!confirmed||!proposal.choices.some(c=>c.teacherId)} onClick={()=>void perform('assignments',{date,scheduleId:proposal.scheduleId,revision:proposal.revision,entries:proposal.choices.filter(c=>c.teacherId),confirmed:true},()=>setDraft(d=>({...d,proposal:null})),'Penetapan relief disimpan.')}><CheckCheck size={17}/>{busy==='assignments'?'Menyimpan…':'Simpan penetapan yang dipilih'}</button></fieldset>
          </section>}
          <div className="filter-bar"><span className="input-icon"><Search size={16}/><input aria-label="Cari relief" placeholder="Cari kelas, guru atau subjek…" value={search} onChange={e=>setSearch(e.target.value)}/></span><select aria-label="Tapis status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Semua status</option><option value="BELUM DITETAPKAN">Belum ditetapkan</option><option value="DITETAPKAN">Ditetapkan</option><option value="SEMAK">Perlu semakan</option></select></div>
          {!filteredTasks.length?<div className="empty-state"><CalendarIcon/><h3>{day.tasks.length?'Tiada rekod sepadan':'Tiada waktu relief'}</h3><p>{day.absences.length?'Semak tarikh, tempoh ketidakhadiran atau tapisan.':'Mulakan dengan merekod guru yang tidak hadir.'}</p></div>:<div className="table-scroll"><table><thead><tr><th>Masa</th><th>Kelas / subjek</th><th>Guru asal</th><th>Guru ganti</th><th></th></tr></thead><tbody>{filteredTasks.map(t=><tr key={t.id}><td className="nowrap"><strong>{clock(t.start)}–{clock(t.end)}</strong><small>Waktu {t.period}</small></td><td><strong>{t.classLabel}</strong><small>{t.subject}{t.room&&` · ${t.room}`}</small></td><td>{t.original}</td><td>{t.assignment&&<strong>{t.assignment.teacherName}</strong>}<span className={`status-tag ${t.status.toLowerCase()}`}>{t.status==='DITETAPKAN'?'Ditetapkan':t.status==='SEMAK'?'Perlu semakan':'Belum ditetapkan'}</span>{t.assignment?.note&&<small>{t.assignment.note}</small>}{t.warnings.map(w=><small className="danger-text" key={w}>{w}</small>)}</td><td><button className="small-button" disabled={!!busy} onClick={()=>{setManual(t);setManualTeacher(t.assignment?.teacherId||'');setManualNote(t.assignment?.note||'');}}>{t.assignment?'Tukar':'Pilih guru'}</button>{t.assignment&&<button className="text-button danger-text" disabled={!!busy} onClick={()=>{if(confirm('Batalkan penetapan ini?'))void perform('assignment-cancel',{date,scheduleId:day.schedule!.id,revision:day.revision,id:t.assignment!.id},()=>{},'Penetapan dibatalkan.');}}>Batalkan</button>}</td></tr>)}</tbody></table></div>}
          {!!day.orphaned.length&&<div className="warning-banner">{day.orphaned.length} rekod memerlukan semakan kerana kelas asal berubah.{day.orphaned.map(a=><div key={a.id}>{a.teacherName} · {a.lessonId}<button className="text-button" disabled={!!busy} onClick={()=>void perform('assignment-cancel',{date,scheduleId:day.schedule!.id,revision:day.revision,id:a.id},()=>{},'Rekod dibatalkan.')}>Batalkan rekod</button></div>)}</div>}
        </section>
      </div>}
      {tab==='summary'&&<section className="panel"><div className="panel-heading"><h2>Ringkasan guru</h2><span>{day.teachers.length} guru</span></div><label className="filter-bar"><span className="input-icon"><Search size={16}/><input aria-label="Cari ringkasan guru" placeholder="Cari nama guru…" value={summarySearch} onChange={e=>setSummarySearch(e.target.value)}/></span></label><div className="table-scroll"><table><thead><tr><th>Guru</th><th>Pengajaran asal</th><th>Relief</th><th>Ketidakhadiran</th></tr></thead><tbody>{day.teachers.filter(t=>t.name.toLowerCase().includes(summarySearch.toLowerCase())).map(t=>{const absence=day.absences.find(a=>a.teacherId===t.id);return <tr key={t.id}><td>{t.name}</td><td>{day.workloads.find(w=>w.id===t.id)?.teaching??0} waktu</td><td>{day.workloads.find(w=>w.id===t.id)?.relief??0} waktu</td><td>{absence?(absence.reason||'Tidak dinyatakan'):'—'}</td></tr>;})}</tbody></table></div></section>}
      {tab==='absences'&&<section className="panel"><div className="panel-heading"><h2>Senarai guru tidak hadir</h2><span>{day.absences.length} guru · {date}</span></div><label className="filter-bar"><span className="input-icon"><Search size={16}/><input aria-label="Cari guru tidak hadir" placeholder="Cari nama atau sebab…" value={absenceSearch} onChange={e=>setAbsenceSearch(e.target.value)}/></span></label><div className="table-scroll"><table><thead><tr><th>Guru / sebab</th><th>Tempoh</th><th>Kelas / waktu</th><th>Relief</th><th></th></tr></thead><tbody>{day.absences.filter(a=>`${a.teacherName} ${a.reason}`.toLowerCase().includes(absenceSearch.toLowerCase())).map(a=>{const tasks=day.tasks.filter(t=>t.teacherId===a.teacherId);return <tr key={a.id}><td><strong>{a.teacherName}</strong><small>{a.reason||'Tidak dinyatakan'}</small></td><td>{a.start===0&&a.end===1439?'Sepanjang hari':`${clock(a.start)}–${clock(a.end)}`}</td><td>{tasks.length?tasks.map(t=><div key={t.id}>{t.classLabel} · W{t.period}<small>{clock(t.start)}–{clock(t.end)} · {t.subject}</small></div>):'Tiada waktu dalam tempoh ini.'}</td><td>{tasks.filter(t=>t.status==='DITETAPKAN').length} ditetapkan<small>{tasks.filter(t=>!t.assignment).length} belum ditetapkan</small>{tasks.some(t=>t.warnings.length>0)&&<small className="danger-text">Perlu semakan</small>}</td><td><button className="text-button danger-text" disabled={!!busy} onClick={()=>{if(confirm(`Batalkan ketidakhadiran ${a.teacherName} dan relief yang berkaitan?`))void perform('absence-cancel',{date,scheduleId:day.schedule!.id,revision:day.revision,id:a.id},()=>{},'Ketidakhadiran dan relief berkaitan dibatalkan.');}}>Batalkan</button></td></tr>;})}</tbody></table></div>{!day.absences.length&&<p className="empty-small">Tiada ketidakhadiran pada tarikh ini.</p>}</section>}
      {manual&&<div className="modal-cover"><section ref={modalRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="manual-title"><div className="panel-heading"><h2 id="manual-title">{manual.classLabel} · {manual.subject}</h2><button className="icon-button" aria-label="Tutup pilihan guru" disabled={!!busy} onClick={()=>setManual(null)}><X/></button></div><p>{clock(manual.start)}–{clock(manual.end)} · Guru asal {manual.original}</p>{candidates.isLoading?<p>Menyemak calon…</p>:candidates.error?<p role="alert">{candidates.error.message}</p>:<div className="candidate-list">{candidates.data?.candidates.map(t=><label key={t.id} className={`check-row candidate ${t.reasons.length?'blocked':''}`}><input type="radio" name="candidate" disabled={!!busy||!!t.reasons.length} checked={manualTeacher===t.id} onChange={()=>setManualTeacher(t.id)}/><span>{t.name}<small>{t.count} relief pada hari ini{t.reasons.length?` · ${t.reasons.join(' ')}`:''}</small></span></label>)}</div>}<label>Catatan<textarea value={manualNote} maxLength={500} disabled={!!busy} onChange={e=>setManualNote(e.target.value)}/></label>{error&&<p className="danger-text" role="alert">{error}</p>}<button className="primary" disabled={!!busy||!manualTeacher||!candidates.data||candidates.data.candidates.find(t=>t.id===manualTeacher)?.reasons.length!==0} onClick={()=>void perform(manual.assignment?'assignment-change':'assignments',{date,scheduleId:day.schedule!.id,revision:day.revision,confirmed:true,entries:[{lessonId:manual.id,teacherId:manualTeacher,note:manualNote} satisfies Choice]},()=>setManual(null),'Penetapan disimpan.')}><Check size={17}/>Simpan penetapan</button></section></div>}
    </div>
    <PrintView day={day}/>
  </>;
}
function CalendarIcon(){return <Clock3 size={20}/>;}
function Stat({label,value,icon,warning=false}:{label:string;value:number;icon:React.ReactNode;warning?:boolean}) {return <div className={`stat-card ${warning?'pending':''}`}><div className="stat-top"><span>{label}</span>{icon}</div><strong>{value}</strong></div>;}
