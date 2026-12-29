import type {EmergencyPreview} from '../../shared/model';
import {clock} from '../../shared/domain';
export function EmergencyReview({preview,confirmed,onConfirm,onSave,onClose,busy,stale}:{preview:EmergencyPreview;confirmed:boolean;onConfirm:(value:boolean)=>void;onSave:()=>void;onClose:()=>void;busy:boolean;stale:boolean}){
 return <section className="emergency-review"><h3>Pratonton kecemasan</h3><p><strong>{preview.teacherName}</strong> · {preview.start}–{preview.end}</p>{preview.existingAbsence&&<p>Tempoh ini digabungkan dengan rekod ketidakhadiran sedia ada. Tempoh asal tidak dipendekkan.</p>}
 <p>{preview.newLessons.length} kelas asal baharu memerlukan relief.</p>{preview.newLessons.map(l=><p key={l.id}>{l.classLabel} · {l.subject} · {clock(l.start)}–{clock(l.end)}</p>)}
 <p>{preview.affected.length} penetapan guru ini perlu dibatalkan kerana bertindih dengan kecemasan:</p>{preview.affected.map(a=><p className="danger-text" key={a.id}>{a.classLabel} · {a.subject} · {clock(a.start)}–{clock(a.end)} · Sesi {a.sessionId}</p>)}
 <p>Penetapan guru lain kekal. Penetapan yang dibatalkan disimpan sebagai BATAL.</p>{stale&&<p className="inline-warning">Data telah berubah. Tutup dan pratonton semula sebelum meneruskan.</p>}
 <label className="check-row"><input type="checkbox" checked={confirmed} disabled={busy||stale} onChange={e=>onConfirm(e.target.checked)}/>Saya mengesahkan perubahan di atas.</label><div className="action-bar"><button className="primary" disabled={busy||!confirmed||stale} onClick={onSave}>Sahkan kecemasan</button><button className="text-button" disabled={busy} onClick={onClose}>Tutup pratonton</button></div></section>;
}
