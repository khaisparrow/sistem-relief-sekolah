import {useState} from 'react';
import type {DayView} from '../../shared/model';
import {ROLE_LABELS} from '../../shared/domain';
export function ReliefTracker({day}:{day:DayView}){
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('');
 const rows=day.teachers.map(t=>({t,w:day.workloads.find(w=>w.id===t.id)!})).filter(({t,w})=>t.name.toLowerCase().includes(search.toLowerCase())&&(!filter||(filter==='assigned'?w.relief>0:filter==='available'?w.relief===0:!!w.blocked))).sort((a,b)=>a.w.relief-b.w.relief||(a.w.week||0)-(b.w.week||0)||a.t.name.localeCompare(b.t.name));
 const assigned=day.workloads.filter(w=>w.relief>0).length;
 return <section className="panel"><div className="panel-heading"><div><h2>Tracker agihan relief</h2><p className="subtle">{day.teachers.length} guru sesi ini · {assigned} sudah diberi relief · {day.teachers.length-assigned} belum diberi relief.</p></div></div>
 <p className="subtle">Jumlah waktu merentas pagi dan petang. Minggu dan bulan merujuk tarikh dipilih; rekod BATAL tidak dikira. Guru yang pernah diberi relief diturunkan keutamaan, bukan disekat terus.</p>
 <div className="filter-bar"><input aria-label="Cari ringkasan guru" value={search} placeholder="Cari nama guru…" onChange={e=>setSearch(e.target.value)}/><select aria-label="Tapis tracker relief" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Semua guru</option><option value="available">Belum diberi relief</option><option value="assigned">Sudah diberi relief</option><option value="blocked">Dikecualikan oleh limiter</option></select></div>
 <div className="table-scroll"><table><thead><tr><th>Guru / jawatan</th><th>Pengajaran asal</th><th>Relief hari ini</th><th>Minggu / bulan</th><th>Kelayakan</th><th>Ketidakhadiran</th></tr></thead><tbody>{rows.map(({t,w})=><tr key={t.id}><td>{t.name}<small>{ROLE_LABELS[t.role||'BIASA']}{!t.roleConfirmed?' · lalai':''}</small></td><td>{w.teaching} waktu{!!w.supplementaryTeaching&&<small>Induk {w.baseTeaching||0} + Tambahan {w.supplementaryTeaching}</small>}</td><td><span className={`status-tag ${w.relief?'ditetapkan':''}`}>{w.relief} waktu</span></td><td>{w.week||0} / {w.month||0} waktu</td><td>{w.blocked||'Boleh dipertimbangkan jika tiada pertindihan'}</td><td>{day.absences.find(a=>a.teacherId===t.id)?.reason||'—'}</td></tr>)}</tbody></table></div>{!rows.length&&<p className="empty-small">Tiada guru sepadan.</p>}
 </section>;
}
