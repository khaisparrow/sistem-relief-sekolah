import type { DayView } from '../../shared/model';
import { clock } from '../../shared/domain';
import { SchoolBadge } from './SchoolBadge';
export function PrintView({ day,scopeLabel }: { day: DayView;scopeLabel:string }) {
  return <article className="print-only"><header className="print-school"><SchoolBadge/><div><h1>{day.schoolName}</h1><h2>Jadual relief · {day.date}</h2></div></header><p>{scopeLabel} | Sesi {day.sessionId}</p><p>{day.stats.absent} guru tidak hadir · {day.stats.total} waktu · {day.stats.pending} belum ditetapkan</p>
    <table><thead><tr><th>Bil.</th><th>Masa</th><th>Kelas / subjek</th><th>Guru asal</th><th>Guru ganti</th><th>Catatan</th></tr></thead><tbody>{day.tasks.map((t,i) => <tr key={t.id}><td>{i+1}</td><td>{clock(t.start)}–{clock(t.end)}<br/>{t.supplementary?"Tambahan · ":"Waktu "}{t.period}</td><td>{t.classLabel}<br/>{t.subject}{t.room && <><br/>{t.room}</>}</td><td>{t.original}</td><td>{t.assignment?.teacherName || 'BELUM DITETAPKAN'}</td><td>{t.assignment?.note}{t.assignment?.mmi&&<div><strong>MMI: {t.assignment.mmi.title}</strong><p className="preserve-lines">{t.assignment.mmi.instructions}</p>{t.assignment.mmi.url&&<small>{t.assignment.mmi.url}</small>}</div>}{t.assignment?.pkOverride&&<small>PK kecemasan: {t.assignment.pkOverride}</small>}{t.warnings.length > 0 && <><br/>SEMAK · {t.warnings.join(' ')}</>}</td></tr>)}</tbody></table>
    {!day.tasks.length && <p>Tiada waktu relief pada tarikh ini.</p>}<p>Sumber jadual · {day.schedule?.label}</p></article>;
}
