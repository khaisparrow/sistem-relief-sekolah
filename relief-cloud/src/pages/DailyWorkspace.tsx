import {flushSync} from 'react-dom';
import {MmiPicker} from '../components/MmiPicker';
import {PrintControls} from '../components/PrintControls';
import {EmergencyReview} from '../components/EmergencyReview';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCheck, Clock3, FileUp, Printer, Search, Sparkles, UsersRound, X } from 'lucide-react';
import type { Absence, AbsenceInput, Choice, DayView, Proposal, Task, EmergencyPreview, EmergencyResult, PrintRequest, PrintReport } from '../../shared/model';
import { REASONS } from '../../shared/model';
import { clock,ROLE_LABELS } from '../../shared/domain';
import { api, type Me, type MutationResult } from '../api';
import { ReliefTracker } from '../components/ReliefTracker';
import { PrintView } from '../components/PrintView';
type QueueEntry = AbsenceInput & { name: string };
interface Props { day: DayView; date: string; tab:'relief'|'summary'|'absences'; me:Me; onBusy:(busy:boolean)=>void; onImport:()=>void; onTracker:()=>void; onLatest:()=>void }
interface AbsenceForm { teacherId:string; reason:string; extra:string; partial:boolean; start:string; end:string }
const blankAbsence=():AbsenceForm=>({teacherId:'',reason:'',extra:'',partial:false,start:'07:30',end:'14:50'});
function fromLegacy(entry?:QueueEntry):AbsenceForm {
  return entry?{teacherId:entry.teacherId,reason:REASONS.includes(entry.reason)?entry.reason:'',extra:REASONS.includes(entry.reason)?'':entry.reason,partial:entry.start!=='00:00'||entry.end!=='23:59',start:entry.start,end:entry.end}:blankAbsence();
}
function readDraft(key:string): {queue:QueueEntry[];proposal:Proposal|null;absence:AbsenceForm;lastBatch?:string;printIds?:string[];emergency?:EmergencyResult} {
  try {
    const value=JSON.parse(sessionStorage.getItem(key)||'null');
    if(value&&Array.isArray(value.queue))return {...value,absence:value.absence||fromLegacy(value.queue[0])};
  } catch { /* A damaged draft can be rebuilt from saved records. */ }
  return {queue:[],proposal:null,absence:blankAbsence()};
}
export function DailyWorkspace({day,date,tab,me,onBusy,onImport,onTracker,onLatest}:Props) {
  const client=useQueryClient(), draftKey=`relief-draft:${me.email}:${date}${day.sessionId==='petang'?':petang':''}`;
  const [draft,setDraft]=useState(()=>readDraft(draftKey));
  const {teacherId,reason,extra,partial,start,end}=draft.absence;
  const setAbsence=(value:Partial<AbsenceForm>)=>{setEmergencyPreview(null);setEmergencyConfirmed(false);setDraft(d=>({...d,absence:{...d.absence,...value}}));};
  const [search,setSearch]=useState(''),[status,setStatus]=useState('');
  const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[confirmed,setConfirmed]=useState(false);
  const [mmiTask,setMmiTask]=useState<Task|null>(null);
  const [manual,setManual]=useState<Task|null>(null),[manualTeacher,setManualTeacher]=useState(''),[manualNote,setManualNote]=useState('');
  const modalRef=useRef<HTMLElement>(null), busyRef=useRef(busy);busyRef.current=busy;
  const [allowPK,setAllowPK]=useState(false),[pkReason,setPKReason]=useState('');
  const [absenceSearch,setAbsenceSearch]=useState('');
  const [emergencyMode,setEmergencyMode]=useState(false),[emergencyPreview,setEmergencyPreview]=useState<{preview:EmergencyPreview;entry:AbsenceInput}|null>(null),[emergencyConfirmed,setEmergencyConfirmed]=useState(false);
  const [printReport,setPrintReport]=useState<PrintReport|null>(null);
  useEffect(()=>{const done=()=>setPrintReport(null);window.addEventListener('afterprint',done);return()=>window.removeEventListener('afterprint',done);},[]);
  const selectedPrint=(draft.printIds||[]).filter(id=>day.tasks.some(t=>t.assignment?.id===id));
  async function print(request:PrintRequest){setBusy('print');setError('');try{const report=await api<PrintReport>('print',{date,...request});flushSync(()=>setPrintReport(report));window.print();}catch(e){setError((e as Error).message);}finally{setBusy('');}}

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
    const handler=(event:BeforeUnloadEvent)=>{if(teacherId||reason||extra||queue.length||proposal?.choices.length){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler);
  },[teacherId,reason,extra,queue.length,proposal]);
  const candidates=useQuery({queryKey:['candidates',date,day.sessionId,manual?.id,day.revision,allowPK],queryFn:()=>api<{revision:string;candidates:{id:string;name:string;reasons:string[];count:number;teaching:number;partner?:boolean;role?:'BIASA'|'GKMP'|'KAUNSELOR'|'PK'}[]}>(`candidates?date=${date}&lessonId=${encodeURIComponent(manual!.id)}${allowPK?'&allowPK=1':''}`),enabled:!!manual});
  function updateDay(result:MutationResult) {
    client.setQueryData(['day',date,me.email,day.sessionId||'pagi'],result.day);
    client.setQueryData(['revision',date,me.email,day.sessionId||'pagi'],{revision:result.day.revision});
  }
  async function perform(action:string,body:object,success:(result:MutationResult)=>void,notice:string) {
    setError('');setMessage('');setBusy(action);
    try {const result=await api<MutationResult>(action,body);updateDay(result);success(result);
      if(result.batchId)setDraft(d=>({...d,lastBatch:result.batchId,printIds:result.createdAssignmentIds||[]}));
      if(result.emergency){setDraft(d=>({...d,lastBatch:undefined,printIds:[],emergency:result.emergency,proposal:null,absence:blankAbsence(),queue:d.queue.filter(a=>a.teacherId!==teacherId)}));setEmergencyPreview(null);setEmergencyConfirmed(false);setEmergencyMode(false);void client.invalidateQueries({queryKey:['day',date]});}
      setMessage(notice);}
    catch(e){setError((e as Error).message);void client.invalidateQueries({queryKey:['day',date]});}
    finally{setBusy('');}
  }
  async function saveAbsence() {
    setError('');
    const joined=[reason,extra.trim()].filter(Boolean).join(' — ');
    const teacher=day.teachers.find(t=>t.id===teacherId);
    if(!teacher||(!emergencyMode&&day.absences.some(a=>a.teacherId===teacherId))){setError('Pilih guru yang belum direkod tidak hadir pada tarikh ini.');return;}
    if(joined.length>300){setError('Gabungan sebab dan catatan melebihi 300 aksara.');return;}
    if(partial&&(!start||!end||start>=end)){setError('Semak masa mula dan tamat.');return;}
    if(emergencyMode){setBusy('emergency/preview');try{const entry={teacherId,start:partial?start:'00:00',end:partial?end:'23:59',reason:joined};const preview=await api<EmergencyPreview>('emergency/preview',{date,scheduleId:day.schedule!.id,entry});setEmergencyPreview({preview,entry});setEmergencyConfirmed(false);}catch(e){setError((e as Error).message);}finally{setBusy('');}return;}
    void perform('absences',{date,scheduleId:day.schedule!.id,entries:[{teacherId,start:partial?start:'00:00',end:partial?end:'23:59',reason:joined}]},()=>setDraft(d=>{
      const remaining=d.queue.filter(a=>a.teacherId!==teacherId);
      return {...d,queue:remaining,absence:fromLegacy(remaining[0])};
    }),`Ketidakhadiran ${teacher.name} disimpan.`);
  }
  function cancelAbsence(absence:Absence){
    if(!confirm(`Padam rekod tidak hadir ${absence.teacherName} pada ${date}, sesi ${day.sessionId||'pagi'}?\nRelief yang tidak lagi diperlukan akan ditandakan BATAL. Relief kelas bersama dikekalkan jika partner masih tidak hadir. Penetapan guru lain kekal.`))return;
    void perform('absence-cancel',{date,scheduleId:day.schedule!.id,revision:day.revision,id:absence.id},result=>{
      const activeIds=new Set([...result.day.tasks.flatMap(t=>t.assignment?[t.assignment.id]:[]),...result.day.orphaned.map(a=>a.id)]),taskIds=new Set(result.day.tasks.map(t=>t.id));
      setDraft(d=>({...d,queue:d.queue.filter(a=>a.teacherId!==absence.teacherId),absence:d.absence.teacherId===absence.teacherId?blankAbsence():d.absence,proposal:d.proposal?{...d.proposal,revision:result.day.revision,choices:d.proposal.choices.filter(c=>taskIds.has(c.lessonId)&&!result.day.tasks.find(t=>t.id===c.lessonId)?.assignment),unavailable:d.proposal.unavailable.filter(id=>taskIds.has(id))}:null,printIds:(d.printIds||[]).filter(id=>activeIds.has(id)),lastBatch:result.day.tasks.some(t=>t.assignment?.batchId===d.lastBatch)?d.lastBatch:undefined,emergency:d.emergency?{...d.emergency,pendingLessonIds:d.emergency.pendingLessonIds.filter(id=>result.day.tasks.some(t=>(t.coveredLessonIds||[t.id]).includes(id)&&!t.assignment))}:undefined}));
      setConfirmed(false);setEmergencyPreview(null);setEmergencyConfirmed(false);void client.invalidateQueries({queryKey:['day',date]});
    },`Rekod tidak hadir ${absence.teacherName} dipadam daripada senarai aktif. Penetapan guru lain dikekalkan.`);
  }
  async function generate(lessonIds?:string[]) {
    if(proposal?.choices.length&&!confirm('Gantikan cadangan yang belum disimpan?'))return;
    setBusy('suggest');setError('');setMessage('');
    try {const p=await api<Proposal>('suggest',{date,lessonIds});setDraft(d=>({...d,proposal:p}));setConfirmed(false);if(!p.choices.length)setMessage('Semua waktu telah ditetapkan atau tiada waktu relief.');}
    catch(e){setError((e as Error).message);}finally{setBusy('');}
  }
  function reset() {
    const count=day.stats.activeAssignments;
    if(!confirm(`Reset ${count} penetapan sesi ${day.sessionId||'pagi'} pada ${date}? Penetapan menjadi BATAL dan rekod ketidakhadiran kekal.`))return;
    void perform('reset',{date,revision:day.revision,confirmed:true,count},()=>setDraft(d=>({...d,proposal:null,lastBatch:undefined,printIds:[],emergency:undefined})),'Penetapan ditandakan BATAL. Cadangan baharu boleh dijana.');
  }
  const eligible=day.teachers.filter(t=>emergencyMode||!day.absences.some(a=>a.teacherId===t.id));
  const filteredTasks=day.tasks.filter(t=>(!status||t.status===status)&&`${t.original} ${t.classLabel} ${t.subject} ${t.assignment?.teacherName??''}`.toLowerCase().includes(search.toLowerCase()));
  const pending=day.stats.pending;
  return <>
    <div className="screen-only">
      {day.latestSchedule&&day.date<day.latestSchedule.effectiveOn&&<div className="warning-banner">Jadual bagi tarikh ini ialah {day.schedule?.label||'belum tersedia'}. Edisi terkini bermula {day.latestSchedule.effectiveOn}.<button className="text-button" disabled={!!busy} onClick={onLatest}>Buka jadual terkini</button></div>}
      <div className="stats-grid"><Stat label="Guru tidak hadir" value={day.stats.absent} icon={<UsersRound size={20}/>}/><Stat label="Waktu perlu diganti" value={day.stats.total} icon={<Clock3 size={20}/>}/><Stat label="Sudah ditetapkan" value={day.stats.assigned} icon={<CheckCheck size={20}/>}/><Stat label="Belum ditetapkan" value={pending} warning={pending>0} icon={<CalendarIcon/>}/></div>
      <div className="source-line"><span>{day.schedule?.label||'Jadual belum diimport'}</span><span>Sesi {day.sessionId||'pagi'} · {day.teachers.length} guru aktif</span>{day.schedule&&<span>Kuat kuasa {day.schedule.effectiveOn}</span>}</div>
      {day.teachers.some(t=>!t.roleConfirmed)&&<div className="info-banner">Profil jawatan masih menggunakan Guru biasa bagi guru yang belum disahkan. Pentadbir perlu menyemak PK, GKMP dan kaunselor dalam menu Profil guru.</div>}
      <div className="tracker-shortcut"><span>{day.workloads.filter(w=>w.relief>0).length} guru sudah diberi relief · {day.workloads.filter(w=>!w.relief).length} belum diberi relief</span><button className="text-button" onClick={onTracker}>Lihat tracker</button></div>
      {error&&<div role="alert" className="error-banner">{error}<button className="icon-button" aria-label="Tutup ralat" onClick={()=>setError('')}><X size={16}/></button></div>}
      {message&&<div role="status" className="success-banner">{message}<button className="icon-button" aria-label="Tutup makluman" onClick={()=>setMessage('')}><X size={16}/></button></div>}
      {!day.schedule&&<section className="empty-panel"><FileUp size={32}/><h2>Sediakan jadual sekolah</h2><p>{me.role==='admin'?'Import fail CSV, Excel atau JSON daripada JadualPDF untuk memulakan relief.':'Pentadbir perlu mengimport jadual sekolah dahulu.'}</p>{me.role==='admin'&&<button className="primary" onClick={onImport}>Import jadual</button>}</section>}
      {tab==='relief'&&day.schedule&&<div className="daily-grid">
        <aside className="panel absence-editor"><div className="panel-heading"><h2>Rekod ketidakhadiran</h2><span className="subtle">{date}</span></div>
          <form onSubmit={e=>{e.preventDefault();if(!busy)void saveAbsence();}}><fieldset disabled={!!busy}>
          <label className="check-row"><input type="checkbox" checked={emergencyMode} onChange={e=>{setEmergencyMode(e.target.checked);setEmergencyPreview(null);setEmergencyConfirmed(false);}}/>Kes kecemasan / perluas tempoh</label>
          {emergencyMode&&<p className="subtle">Boleh merekod guru yang sedang memegang relief. Semak penetapan terjejas sebelum sahkan.</p>}
          <label>Guru tidak hadir<select aria-label="Guru tidak hadir" required value={teacherId} onChange={e=>setAbsence({teacherId:e.target.value})}><option value="">Pilih guru</option>{eligible.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}{teacherId&&!eligible.some(t=>t.id===teacherId)&&<option value={teacherId} disabled>Guru telah direkod atau tiada dalam jadual ini</option>}</select></label>
          <label>Sebab ketidakhadiran<select aria-label="Sebab ketidakhadiran" value={reason} onChange={e=>setAbsence({reason:e.target.value})}><option value="">Pilih sebab</option>{REASONS.map(r=><option key={r}>{r}</option>)}</select></label>
          <label>Sebab lain / catatan<input aria-label="Sebab lain" value={extra} maxLength={300} onChange={e=>setAbsence({extra:e.target.value})} placeholder="Jika tiada dalam pilihan"/></label>
          <label>Tempoh<select aria-label="Tempoh" value={partial?'partial':'all'} onChange={e=>setAbsence({partial:e.target.value==='partial'})}><option value="all">Sepanjang sesi dipilih</option><option value="partial">Sebahagian hari</option></select></label>
          {partial&&<div className="two-fields"><label>Mula<input type="time" value={start} onChange={e=>setAbsence({start:e.target.value})}/></label><label>Tamat<input type="time" value={end} onChange={e=>setAbsence({end:e.target.value})}/></label></div>}
          {queue.length>0&&<p className="inline-warning">{queue.length} draf daripada borang lama masih belum disimpan. Semak dan simpan setiap guru satu persatu.</p>}
          <button className="primary full" type="submit" disabled={!eligible.some(t=>t.id===teacherId)}><Check size={16}/>{busy?'Memproses…':emergencyMode?'Pratonton kecemasan':'Simpan ketidakhadiran'}</button></fieldset></form>
          {emergencyPreview&&<EmergencyReview preview={emergencyPreview.preview} stale={emergencyPreview.preview.revision!==day.revision} confirmed={emergencyConfirmed} onConfirm={setEmergencyConfirmed} busy={!!busy} onClose={()=>setEmergencyPreview(null)} onSave={()=>void perform('emergency/commit',{date,scheduleId:day.schedule!.id,entry:emergencyPreview.entry,token:emergencyPreview.preview.token,confirmed:true},()=>{},'Kecemasan disimpan. Tetapkan pengganti untuk waktu terjejas sahaja.')}/>}
          <section className="recorded-absences" aria-labelledby="recorded-absences-title"><h3 id="recorded-absences-title">Guru telah direkod ({day.absences.length})</h3><p className="subtle">Tersalah pilih nama? Padam rekod ketidakhadiran guru di bawah.</p>{!day.absences.length?<p className="empty-small">Belum ada guru direkod tidak hadir.</p>:<ul>{day.absences.map(a=><li key={a.id}><strong>{a.teacherName}</strong><small>{a.reason||'Sebab tidak dinyatakan'}</small><small>{a.start===0&&a.end===1439?'Sepanjang sesi':`${clock(a.start)}–${clock(a.end)}`} · {day.tasks.filter(t=>(t.teacherIds||[t.teacherId]).includes(a.teacherId)).length} waktu</small><button className="text-button danger-text" aria-label={`Padam ketidakhadiran ${a.teacherName}`} disabled={!!busy} onClick={()=>cancelAbsence(a)}>Padam ketidakhadiran</button></li>)}</ul>}</section>
        </aside>
        <section className="panel relief-panel"><div className="panel-heading"><div><h2>Penetapan relief</h2><p className="subtle">Semak calon dan agihkan waktu secara berkumpulan.</p></div><button className="icon-button" aria-label="Cetak jadual" disabled={!!busy} onClick={()=>void print({mode:'all'})}><Printer size={19}/></button></div>
          <div className="action-bar"><button className="primary" disabled={!!busy||!pending} onClick={()=>void generate()}><Sparkles size={17}/>{busy==='suggest'?'Menyusun cadangan…':'Cadangkan guru ganti'}</button><button className="danger-quiet" disabled={!!busy||!day.stats.activeAssignments} onClick={reset}>Reset penetapan</button></div>
          {proposal&&proposal.choices.length>0&&<section className="proposal-box"><div className="panel-heading"><h3>Semak cadangan</h3><button className="text-button" disabled={!!busy} onClick={()=>{if(confirm('Buang draf cadangan?'))setDraft(d=>({...d,proposal:null}));}}>Buang cadangan</button></div>
            {proposal.revision!==day.revision&&<p className="inline-warning">Data telah berubah. Draf dikekalkan. Semak pilihan atau jana semula cadangan.</p>}
            <p className="subtle">Diutamakan mengikut jumlah relief harian, kemudian waktu pengajaran asal. Semak tugas luar jadual sebelum simpan.</p>
            <fieldset disabled={!!busy}><div className="table-scroll proposal-scroll"><table><thead><tr><th>Waktu / kelas</th><th>Guru ganti</th><th>Catatan</th></tr></thead><tbody>{proposal.choices.map((choice,i)=>{
              const task=day.tasks.find(t=>t.id===choice.lessonId);
              return <tr key={choice.lessonId}><td><strong>{task?.classLabel||choice.lessonId}</strong><small>{task?`${task.original} / ${clock(task.start)}–${clock(task.end)} · ${task.subject}`:'Waktu telah berubah'}</small></td><td>{choice.recommendation&&<small className="partner-label">{choice.recommendation}</small>}<select aria-label={`Cadangan ${choice.lessonId}`} value={choice.teacherId} onChange={e=>{setConfirmed(false);setDraft(d=>({...d,proposal:d.proposal?{...d.proposal,choices:d.proposal.choices.map((x,j)=>j===i?{...x,teacherId:e.target.value,recommendation:'Pilihan manual'}:x)}:null}));}}><option value="">Belum ditetapkan</option>{day.teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></td><td><input aria-label={`Catatan ${choice.lessonId}`} maxLength={500} value={choice.note} onChange={e=>{setConfirmed(false);setDraft(d=>({...d,proposal:d.proposal?{...d.proposal,choices:d.proposal.choices.map((x,j)=>j===i?{...x,note:e.target.value}:x)}:null}));}}/></td></tr>;
            })}</tbody></table></div><label className="check-row confirm-row"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Saya sudah menyemak pilihan guru ganti.</label>
            <button className="primary" disabled={!confirmed||!proposal.choices.some(c=>c.teacherId)} onClick={()=>void perform('assignments',{date,scheduleId:proposal.scheduleId,revision:proposal.revision,entries:proposal.choices.filter(c=>c.teacherId),confirmed:true},()=>setDraft(d=>({...d,proposal:null})),'Penetapan relief disimpan.')}><CheckCheck size={17}/>{busy==='assignments'?'Menyimpan…':'Simpan penetapan yang dipilih'}</button></fieldset>
          </section>}
          {draft.emergency&&<div className="warning-banner"><strong>Susulan kes kecemasan</strong><p>{draft.emergency.pendingLessonIds.filter(id=>day.tasks.some(t=>(t.coveredLessonIds||[t.id]).includes(id)&&!t.assignment)).length} waktu kes ini masih belum ditetapkan dalam sesi ini.</p>{draft.emergency.affectedSessions.some(s=>s!==day.sessionId)&&<p>Turut menjejaskan sesi {draft.emergency.affectedSessions.filter(s=>s!==day.sessionId).join(', ')}. Buka sesi itu untuk menyemak dan mengganti penetapan yang dibatalkan.</p>}<button className="small-button" disabled={!!busy||!draft.emergency.pendingLessonIds.some(id=>day.tasks.some(t=>(t.coveredLessonIds||[t.id]).includes(id)&&!t.assignment))} onClick={()=>void generate(draft.emergency!.pendingLessonIds)}>Cadangkan untuk kes ini</button><button className="text-button" onClick={()=>setDraft(d=>({...d,emergency:undefined}))}>Tutup makluman</button></div>}
          <PrintControls day={day} batchId={draft.lastBatch} selected={selectedPrint} busy={!!busy} onPrint={request=>void print(request)}/>
          <div className="filter-bar"><span className="input-icon"><Search size={16}/><input aria-label="Cari relief" placeholder="Cari kelas, guru atau subjek…" value={search} onChange={e=>setSearch(e.target.value)}/></span><select aria-label="Tapis status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Semua status</option><option value="BELUM DITETAPKAN">Belum ditetapkan</option><option value="DITETAPKAN">Ditetapkan</option><option value="SEMAK">Perlu semakan</option></select></div>
          {!filteredTasks.length?<div className="empty-state"><CalendarIcon/><h3>{day.tasks.length?'Tiada rekod sepadan':'Tiada waktu relief'}</h3><p>{day.absences.length?'Semak tarikh, tempoh ketidakhadiran atau tapisan.':'Mulakan dengan merekod guru yang tidak hadir.'}</p></div>:<div className="table-scroll"><table><thead><tr><th>Cetak</th><th>Masa</th><th>Kelas / subjek</th><th>Guru asal</th><th>Guru ganti</th><th></th></tr></thead><tbody>{filteredTasks.map(t=><tr key={t.id}><td>{t.assignment&&<input type="checkbox" aria-label={`Cetak ${t.classLabel} waktu ${t.period}`} checked={selectedPrint.includes(t.assignment.id)} onChange={e=>{const id=t.assignment!.id;setDraft(d=>({...d,printIds:e.target.checked?[...selectedPrint,id]:selectedPrint.filter(x=>x!==id)}));}}/>}</td><td className="nowrap"><strong>{clock(t.start)}–{clock(t.end)}</strong><small>{t.supplementary?"Tambahan · ":"Waktu "}{t.period}</small></td><td><strong>{t.classLabel}</strong><small>{t.subject}{t.room&&` · ${t.room}`}</small></td><td>{t.original}{t.partnerNames?.length? <small className="partner-label">Partner: {t.partnerNames.join(", ")}</small>:null}{(t.coveredLessonIds?.length||0)>1&&<small>Kelas bersama · satu pengganti</small>}</td><td>{t.assignment&&<strong>{t.assignment.teacherName}</strong>}<span className={`status-tag ${t.status.toLowerCase()}`}>{t.status==='DITETAPKAN'?'Ditetapkan':t.status==='SEMAK'?'Perlu semakan':'Belum ditetapkan'}</span>{t.assignment?.note&&<small>{t.assignment.note}</small>}{t.assignment?.mmi&&<small>MMI: {t.assignment.mmi.title}</small>}{t.warnings.map(w=><small className="danger-text" key={w}>{w}</small>)}</td><td><button className="small-button" disabled={!!busy} onClick={()=>{setManual(t);setAllowPK(!!t.assignment?.pkOverride);setPKReason(t.assignment?.pkOverride||'');setManualTeacher(t.assignment?.teacherId||'');setManualNote(t.assignment?.note||'');}}>{t.assignment?'Tukar':'Pilih guru'}</button>{t.assignment&&<button className="small-button" disabled={!!busy} onClick={()=>setMmiTask(t)}>MMI</button>}{t.assignment&&<button className="text-button danger-text" disabled={!!busy} onClick={()=>{if(confirm('Batalkan penetapan ini?'))void perform('assignment-cancel',{date,scheduleId:day.schedule!.id,revision:day.revision,id:t.assignment!.id},()=>{},'Penetapan dibatalkan.');}}>Batalkan</button>}</td></tr>)}</tbody></table></div>}
          {!!day.orphaned.length&&<div className="warning-banner">{day.orphaned.length} rekod memerlukan semakan kerana kelas asal berubah.{day.orphaned.map(a=><div key={a.id}>{a.teacherName} · {a.lessonId}<button className="text-button" disabled={!!busy} onClick={()=>void perform('assignment-cancel',{date,scheduleId:day.schedule!.id,revision:day.revision,id:a.id},()=>{},'Rekod dibatalkan.')}>Batalkan rekod</button></div>)}</div>}
        </section>
      </div>}
      {tab==='summary'&&<ReliefTracker day={day}/>}
      {tab==='absences'&&<section className="panel"><div className="panel-heading"><h2>Senarai guru tidak hadir</h2><span>{day.absences.length} guru · {date}</span></div><label className="filter-bar"><span className="input-icon"><Search size={16}/><input aria-label="Cari guru tidak hadir" placeholder="Cari nama atau sebab…" value={absenceSearch} onChange={e=>setAbsenceSearch(e.target.value)}/></span></label><div className="table-scroll"><table><thead><tr><th>Guru / sebab</th><th>Tempoh</th><th>Kelas / waktu</th><th>Relief</th><th></th></tr></thead><tbody>{day.absences.filter(a=>`${a.teacherName} ${a.reason}`.toLowerCase().includes(absenceSearch.toLowerCase())).map(a=>{const tasks=day.tasks.filter(t=>(t.teacherIds||[t.teacherId]).includes(a.teacherId));return <tr key={a.id}><td><strong>{a.teacherName}</strong><small>{a.reason||'Tidak dinyatakan'}</small></td><td>{a.start===0&&a.end===1439?'Sepanjang sesi':`${clock(a.start)}–${clock(a.end)}`}</td><td>{tasks.length?tasks.map(t=><div key={t.id}>{t.classLabel} · W{t.period}<small>{clock(t.start)}–{clock(t.end)} · {t.subject}</small></div>):'Tiada waktu dalam tempoh ini.'}</td><td>{tasks.filter(t=>t.status==='DITETAPKAN').length} ditetapkan<small>{tasks.filter(t=>!t.assignment).length} belum ditetapkan</small>{tasks.some(t=>t.warnings.length>0)&&<small className="danger-text">Perlu semakan</small>}</td><td><button className="text-button danger-text" disabled={!!busy} aria-label={`Padam ketidakhadiran ${a.teacherName}`} onClick={()=>cancelAbsence(a)}>Padam ketidakhadiran</button></td></tr>;})}</tbody></table></div>{!day.absences.length&&<p className="empty-small">Tiada ketidakhadiran pada tarikh ini.</p>}</section>}
      {manual&&<div className="modal-cover"><section ref={modalRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="manual-title"><div className="panel-heading"><h2 id="manual-title">{manual.classLabel} · {manual.subject}</h2><button className="icon-button" aria-label="Tutup pilihan guru" disabled={!!busy} onClick={()=>setManual(null)}><X/></button></div><p>{clock(manual.start)}–{clock(manual.end)} · Guru asal {manual.original}</p>{me.role==='admin'&&<label className="check-row"><input type="checkbox" checked={allowPK} disabled={!!busy} onChange={e=>setAllowPK(e.target.checked)}/>Tunjukkan Penolong Kanan untuk kecemasan</label>}{allowPK&&<label>Sebab menggunakan PK<input aria-label="Sebab pengecualian PK" value={pkReason} maxLength={300} onChange={e=>setPKReason(e.target.value)} placeholder="Sekurang-kurangnya 10 aksara"/></label>}{candidates.isLoading?<p>Menyemak calon…</p>:candidates.error?<p role="alert">{candidates.error.message}</p>:<div className="candidate-list">{candidates.data?.candidates.map(t=><label key={t.id} className={`check-row candidate ${t.reasons.length?'blocked':''}`}><input type="radio" name="candidate" disabled={!!busy||!!t.reasons.length} checked={manualTeacher===t.id} onChange={()=>setManualTeacher(t.id)}/><span>{t.name}{t.partner&&<strong className="partner-label"> · Partner</strong>}<small>{ROLE_LABELS[t.role||'BIASA']} · {t.teaching} pengajaran asal · {t.count} relief pada hari ini{t.reasons.length?` · ${t.reasons.join(' ')}`:''}</small></span></label>)}</div>}<label>Catatan<textarea value={manualNote} maxLength={500} disabled={!!busy} onChange={e=>setManualNote(e.target.value)}/></label>{error&&<p className="danger-text" role="alert">{error}</p>}<button className="primary" disabled={!!busy||!manualTeacher||!candidates.data||candidates.data.candidates.find(t=>t.id===manualTeacher)?.reasons.length!==0||(candidates.data?.candidates.find(t=>t.id===manualTeacher)?.role==='PK'&&pkReason.trim().length<10)} onClick={()=>void perform(manual.assignment?'assignment-change':'assignments',{date,scheduleId:day.schedule!.id,revision:day.revision,confirmed:true,entries:[{lessonId:manual.id,teacherId:manualTeacher,note:manualNote,pkOverride:allowPK&&candidates.data?.candidates.find(t=>t.id===manualTeacher)?.role==='PK'?pkReason:undefined} satisfies Choice]},()=>setManual(null),'Penetapan disimpan.')}><Check size={17}/>Simpan penetapan</button></section></div>}
    </div>
    {mmiTask&&<MmiPicker task={mmiTask} date={date} onBusy={value=>{setBusy(value?'mmi':'');onBusy(value);}} onClose={()=>setMmiTask(null)}/>}
    {printReport&&<PrintView day={printReport.day} scopeLabel={printReport.scopeLabel}/>}
  </>;
}
function CalendarIcon(){return <Clock3 size={20}/>;}
function Stat({label,value,icon,warning=false}:{label:string;value:number;icon:React.ReactNode;warning?:boolean}) {return <div className={`stat-card ${warning?'pending':''}`}><div className="stat-top"><span>{label}</span>{icon}</div><strong>{value}</strong></div>;}
