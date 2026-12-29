import {useState} from 'react';
import type {DayView,PrintRequest} from '../../shared/model';
export function PrintControls({day,batchId,selected,onPrint,busy}:{day:DayView;batchId?:string;selected:string[];onPrint:(request:PrintRequest)=>void;busy:boolean}){
 const [teacherId,setTeacherId]=useState('');
 const replacements=[...new Map(day.tasks.filter(t=>t.assignment).map(t=>[t.assignment!.teacherId,t.assignment!.teacherName])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
 return <section className="print-controls"><h3>Cetakan relief</h3><label>Guru ganti untuk cetakan<select aria-label="Guru ganti untuk cetakan" value={teacherId} onChange={e=>setTeacherId(e.target.value)}><option value="">Semua guru dalam skop cetakan</option>{replacements.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <div className="action-bar"><button className="small-button" disabled={busy||!batchId} onClick={()=>onPrint({mode:'batch',batchId,teacherId})}>Cetak relief baharu sahaja</button><button className="small-button" disabled={busy||!selected.length} onClick={()=>onPrint({mode:'selected',ids:selected,teacherId})}>Cetak pilihan ({selected.length})</button><button className="text-button" disabled={busy} onClick={()=>onPrint({mode:'all',teacherId})}>Cetak jadual penuh</button></div><p className="subtle">“Baharu” ialah penetapan aktif daripada simpanan terakhir dalam tab ini. Tandakan kotak pada rekod tersimpan untuk cetakan lain. Tapisan guru mengecilkan skop yang dipilih.</p></section>;
}
