import {SupplementaryPage} from './SupplementaryPage';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ClipboardList, FileUp, LogOut, RefreshCw, ShieldCheck, UsersRound, UserCog, GraduationCap, type LucideIcon } from 'lucide-react';
import { api, ApiError, currentSession, localUser, type Me } from '../api';
import { signOut } from '../auth';
import { Login } from './Login';
import type { DayView } from '../../shared/model';
import { today } from '../../shared/domain';
import { DailyWorkspace } from './DailyWorkspace';
import { ImportPage } from './ImportPage';
import { ExtraTeachersPage } from './ExtraTeachersPage';
import {PartnerPage} from './PartnerPage';
import {PortalLinksPage} from './PortalLinksPage';
import {MmiPage} from './MmiPage';
import { ProfilePage } from './ProfilePage';
import { AccessPage } from './AccessPage';
import { SchoolBadge } from '../components/SchoolBadge';

export function App() {
  const client = useQueryClient();
  const [date,setDate] = useState(today()), [tab,setTab] = useState<'relief'|'summary'|'absences'|'import'|'access'|'profiles'|'extras'|'partners'|'portal-links'|'mmi'|'supplementary'>('relief');
  const [session,setSession]=useState(currentSession());
  const [busy,setBusy] = useState(false), [notice,setNotice] = useState('');
  const me = useQuery({ queryKey:['me'], queryFn:()=>api<Me>('me'), retry:false });
  const day = useQuery({ queryKey:['day',date,me.data?.email,session], queryFn:()=>api<DayView>('day?date='+date), enabled:!!me.data });
  const epoch = useQuery({ queryKey:['revision',date,me.data?.email,session], queryFn:()=>api<{revision:string}>('revision?date='+date), enabled:!!me.data, refetchInterval:15000, refetchIntervalInBackground:false });
  useEffect(()=>{
    if (epoch.data && day.data && epoch.dataUpdatedAt > day.dataUpdatedAt && epoch.data.revision !== day.data.revision) {
      setNotice('Ada perubahan daripada pengguna lain. Data harian sedang diselaraskan.');
      void client.invalidateQueries({queryKey:['day',date]});
    }
  },[epoch.data,epoch.dataUpdatedAt,date,day.data,day.dataUpdatedAt,client]);
  const navigation: {key:typeof tab;icon:LucideIcon;label:string}[] = [
    { key:'relief' as const, icon:CalendarDays, label:'Relief harian' },
    { key:'summary' as const, icon:UsersRound, label:'Ringkasan guru' },
    { key:'absences' as const, icon:ClipboardList, label:'Guru tidak hadir' },{key:'mmi',icon:GraduationCap,label:'Bank MMI'}
  ];
  if (me.data?.role === 'admin') navigation.push({key:'supplementary',icon:CalendarDays,label:'Jadual Tambahan'},{ key:'import',icon:FileUp,label:'Import jadual' },{key:'access',icon:UserCog,label:'Pengurusan AJK'},{key:'profiles',icon:GraduationCap,label:'Profil guru'},{key:'extras',icon:UsersRound,label:'Guru Tambahan'},{key:'partners',icon:UsersRound,label:'Partner mengajar'},{key:'portal-links',icon:ShieldCheck,label:'Pautan guru'});
  const title = tab==='supplementary'?'Jadual Tambahan':tab==='partners'?'Partner mengajar':tab==='portal-links'?'Pautan semakan guru':tab==='mmi'?'Bank bahan MMI':tab === 'relief' ? 'Relief harian' : tab === 'summary' ? 'Ringkasan guru' : tab === 'absences' ? 'Senarai guru tidak hadir' : tab==='access'?'Pengurusan AJK':tab==='extras'?'Guru Tambahan':tab==='profiles'?'Profil guru':'Import jadual';
  if(!import.meta.env.DEV&&me.error instanceof ApiError&&me.error.status===401)return <Login/>;
  return <div className="app-shell">
    <aside className="sidebar screen-only"><a href="/" className="brand school-brand"><SchoolBadge/><span>Relief<span className="brand-school">SMK Taman Desa 2</span></span></a>
      <nav aria-label="Navigasi utama">{navigation.map(item=><button key={item.key} className={tab===item.key?'nav-item active':'nav-item'} disabled={busy} onClick={()=>setTab(item.key)}><item.icon size={19}/>{item.label}</button>)}</nav>
      <div className="sidebar-bottom"><ShieldCheck size={18}/><span>{me.data?.role==='admin'?'Pentadbir':'AJK relief'}<small>{me.data?.email || 'Menyemak akses…'}</small></span></div>
    </aside>
    <main className="content">
      <header className="topbar screen-only"><div><p className="eyebrow">PENGURUSAN GURU GANTI</p><h1>{title}</h1><p className="school-name">{day.data?.schoolName || 'Sistem Relief Sekolah'}</p></div>
        <div className="top-actions">{me.data?.local ? <label className="local-user">Mod setempat<select aria-label="Akaun ujian" value={localUser()} disabled={busy} onChange={e=>{sessionStorage.setItem('relief-local-user',e.target.value);location.reload();}}><option>admin@example.test</option><option>ajk1@example.test</option><option>ajk2@example.test</option></select></label> : (me.data||me.error) && <button className="icon-button" aria-label="Log keluar" disabled={busy} onClick={()=>void signOut().catch(e=>setNotice(e.message))}><LogOut size={18}/></button>}</div>
      </header>
      <div className="day-toolbar screen-only"><label>Sesi<select aria-label="Sesi sekolah" disabled={busy} value={session} onChange={e=>{const value=e.target.value as 'pagi'|'petang';sessionStorage.setItem('relief-session',value);setSession(value);setNotice('');}}><option value="pagi">Pagi</option><option value="petang">Petang</option></select></label><label><CalendarDays size={18}/><span className="sr-only">Tarikh relief</span><input aria-label="Tarikh relief" type="date" value={date} min="2000-01-01" max="2100-12-31" disabled={busy} onChange={e=>{if(e.target.value){setDate(e.target.value);setNotice('');}}}/></label><div className="sync-state"><span className="status-dot"/>{day.isFetching?'Menyelaraskan…':'Semakan perubahan setiap 15 saat'}<button className="icon-button" aria-label="Muat semula" disabled={busy||day.isFetching} onClick={()=>{setNotice('');void day.refetch();}}><RefreshCw size={17}/></button></div></div>
      {me.data?.local && <div className="local-banner screen-only">Mod setempat menggunakan nama dan jadual contoh. Data Neon digunakan selepas sambungan deployment disediakan.</div>}
      {notice && <div className="info-banner screen-only" role="status">{notice}<button className="text-button" onClick={()=>setNotice('')}>Tutup</button></div>}
      {(me.error || day.error) && <div className="error-banner screen-only" role="alert">{(me.error||day.error)?.message}<button className="text-button" onClick={()=>location.reload()}>Cuba semula</button></div>}
      {!me.data || !day.data ? <div className="loading-grid" aria-busy={true}>{!me.error&&!day.error&&Array.from({length:4},(_,i)=><div key={i} className="skeleton"/>)}</div> : <>
        {tab==='supplementary'?(me.data.role==='admin'?<SupplementaryPage key={session} date={date} onBusy={setBusy}/>:null):tab==='mmi'?<MmiPage admin={me.data.role==='admin'} onBusy={setBusy}/>:tab==='partners'?(me.data.role==='admin'?<PartnerPage key={session} onBusy={setBusy}/>:null):tab==='portal-links'?(me.data.role==='admin'?<PortalLinksPage onBusy={setBusy}/>:null):tab==='extras'?(me.data.role==='admin'?<ExtraTeachersPage onBusy={setBusy}/>:null):tab==='profiles'?(me.data.role==='admin'?<ProfilePage onBusy={setBusy}/>:null):tab==='access'?(me.data.role==='admin'?<AccessPage email={me.data.email} onBusy={setBusy}/>:null):tab==='import' ? <ImportPage key={me.data.email+session} onBusy={setBusy} onComplete={effective=>{setDate(effective>today()?effective:today());setTab('relief');void client.invalidateQueries({queryKey:['day']});}}/> :
          <DailyWorkspace key={date+session+me.data.email} date={date} day={day.data} tab={tab} me={me.data} onBusy={setBusy} onImport={()=>setTab('import')} onTracker={()=>setTab('summary')} onLatest={()=>setDate(day.data!.latestSchedule!.effectiveOn)} />}
      </>}
    </main>
  </div>;
}
