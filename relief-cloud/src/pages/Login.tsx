import { useState, type FormEvent } from 'react';
import { ArrowRight, Mail, ShieldCheck } from 'lucide-react';
import { authAction } from '../auth';
import { SchoolBadge } from '../components/SchoolBadge';

export function Login() {
  const [email,setEmail]=useState(''),[otp,setOtp]=useState(''),[sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  async function send(){await authAction('email-otp/send-verification-otp',{email});setSent(true);setMessage('Permintaan kod telah dihantar. Semak peti masuk dan folder spam.');}
  async function submit(event:FormEvent){event.preventDefault();setError('');setBusy(true);try{if(!sent)await send();else{await authAction('sign-in/email-otp',{email,otp});location.reload();}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <main className="login-shell"><section className="login-intro"><div className="login-brand"><SchoolBadge className="login-badge"/><span>Relief Sekolah<small>SMK Taman Desa 2</small></span></div><div><span className="login-kicker">PENGURUSAN GURU GANTI</span><h1>Susun relief.<br/>Teruskan pembelajaran.</h1><p>Rekod ketidakhadiran, semak guru yang tersedia dan tetapkan relief bersama AJK sekolah.</p></div><p className="login-footer"><ShieldCheck size={17}/>Akses untuk petugas yang dibenarkan oleh sekolah.</p></section>
    <section className="login-content"><form className="login-card" onSubmit={e=>void submit(e)}><span className="login-symbol"><Mail size={25}/></span><h2>{sent?'Semak e-mel cikgu':'Selamat datang'}</h2><p>{sent?`Masukkan kod enam digit yang dihantar ke ${email}.`:'Log masuk dengan kod sekali guna melalui e-mel.'}</p>
      <fieldset disabled={busy}><label>E-mel<input aria-label="E-mel log masuk" type="email" autoComplete="email" required value={email} readOnly={sent} onChange={e=>setEmail(e.target.value)} placeholder="nama@gmail.com"/></label>{sent&&<label>Kod pengesahan<input aria-label="Kod pengesahan" autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,''))}/></label>}
      {error&&<div className="error-banner" role="alert">{error}</div>}{message&&<p className="success-banner" role="status">{message}</p>}<button className="primary full" type="submit">{busy?'Sila tunggu…':sent?'Log masuk':'Hantar kod'}<ArrowRight size={17}/></button>
      {sent&&<div className="row-between"><button className="text-button" type="button" onClick={()=>{setSent(false);setOtp('');setError('');setMessage('');}}>Tukar e-mel</button><button className="text-button" type="button" onClick={()=>{setBusy(true);setError('');void send().catch(e=>setError(e.message)).finally(()=>setBusy(false));}}>Hantar semula kod</button></div>}</fieldset><p className="login-help">E-mel belum dibenarkan? Hubungi pentadbir sekolah untuk mendapatkan akses.</p>
    </form></section></main>;
}
