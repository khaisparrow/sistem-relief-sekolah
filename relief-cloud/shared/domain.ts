import type { Absence, AbsenceInput, Assignment, Choice, Context, DayView, ImportRequest, PreparedImport, Proposal, Teacher, Lesson } from './model';

export class AppError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function assert(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new AppError(message, status);
}
export function text(value: unknown, max = 300): string {
  assert(typeof value === 'string', 'Nilai teks tidak sah.');
  const result = value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim();
  assert(result.length <= max, `Teks melebihi ${max} aksara.`);
  return result;
}
export function dateValue(value: unknown): string {
  assert(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), 'Tarikh tidak sah.');
  const date = new Date(value + 'T12:00:00Z');
  assert(!isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= '2000-01-01' && value <= '2100-12-31', 'Tarikh tidak sah.');
  return value;
}
export function today(): string { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
export function minutes(value: unknown): number {
  assert(typeof value === 'string', 'Masa mesti menggunakan HH:mm.');
  const match = /^(\d{1,2}):(\d{2})(?::00)?$/.exec(value.trim());
  assert(match && +match[1] < 24 && +match[2] < 60, 'Masa mesti menggunakan HH:mm.');
  return +match[1] * 60 + +match[2];
}
export const clock = (value: number) => `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
export const weekday = (date: string) => new Date(date + 'T12:00:00Z').getUTCDay();
export const overlaps = (a: number, b: number, c: number, d: number) => a < d && c < b;
export const revision = (c: Context) => `${c.schoolRevision}:${c.dayRevision}:${c.schedule?.id ?? 'none'}`;
export const nameKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
export function sameSchedule(c: Context, scheduleId: unknown) {
  assert(c.schedule && scheduleId === c.schedule.id, 'Jadual telah berubah. Muat semula dan semak draf.', 409);
}
export function sessionValue(value:unknown):'pagi'|'petang' {assert(value==='pagi'||value==='petang','Sesi tidak sah.');return value;}
export const ROLE_LABELS={BIASA:'Guru biasa',GKMP:'GKMP',KAUNSELOR:'Kaunselor',PK:'Penolong Kanan'};
export function policyReason(c:Context,id:string,allowPK=false,index=availability(c)){
 if(c.policyEffectiveOn&&c.date<c.policyEffectiveOn)return '';
 const role=index.roles.get(id)||'BIASA',count=index.lessons.get(id)?.length||0;
 if(role==='PK')return allowPK?'':'Penolong Kanan: pilihan kecemasan pentadbir sahaja.';
 const limit=role==='GKMP'?5:role==='KAUNSELOR'?3:7;
 return count>=limit?`${ROLE_LABELS[role]} mempunyai ${count} waktu pengajaran asal (ambang ${limit}).`:'';
}
export function availability(c:Context) {
  const roles=new Map(c.teachers.map(t=>[t.id,t.role||'BIASA']));
  const windows=new Map<string,{start:number;end:number}>();
  for(const l of (c.allLessons||c.lessons))if(l.day===weekday(c.date)){const session=l.sessionId||c.sessionId||'pagi',old=windows.get(session);windows.set(session,{start:Math.min(old?.start??l.start,l.start),end:Math.max(old?.end??l.end,l.end)});}
  const absenceOverlaps=(a:Absence,l:Lesson)=>{
    if((a.sessionId||'pagi')===(l.sessionId||c.sessionId||'pagi'))return overlaps(a.start,a.end,l.start,l.end);
    const window=windows.get(a.sessionId||'pagi');return !!window&&overlaps(Math.max(a.start,window.start),Math.min(a.end,window.end),l.start,l.end);
  };
  const roster=new Set(c.teachers.map(t=>t.id)),byId=new Map((c.allLessons||c.lessons).map(l=>[l.id,l]));
  const lessons=new Map<string,Lesson[]>(),absences=new Map<string,Absence[]>(),assignments=new Map<string,Assignment[]>();
  for(const l of (c.allLessons||c.lessons))if(l.day===weekday(c.date))lessons.set(l.teacherId,[...(lessons.get(l.teacherId)||[]),l]);
  for(const a of (c.allAbsences||c.absences))if(a.status==='AKTIF')absences.set(a.teacherId,[...(absences.get(a.teacherId)||[]),a]);
  const reserve=(a:Assignment)=>assignments.set(a.teacherId,[...(assignments.get(a.teacherId)||[]),a]);
  for(const a of (c.allAssignments||c.assignments))if(a.status==='AKTIF')reserve(a);
  return {roster,byId,lessons,absences,assignments,reserve,roles,absenceOverlaps};
}
export function partnerFor(c:Context,lesson:Lesson,teacherId:string){return (c.partners||[]).find(r=>(r.sessionId||'pagi')===(lesson.sessionId||c.sessionId||'pagi')&&nameKey(r.subject)===nameKey(lesson.subject)&&(!r.classLabel||nameKey(r.classLabel)===nameKey(lesson.classLabel))&&((r.teacherA===lesson.teacherId&&r.teacherB===teacherId)||(r.teacherB===lesson.teacherId&&r.teacherA===teacherId)));}
export function sharedPartnerClass(c:Context,lesson:Lesson,other:Lesson,teacherId:string){return !!partnerFor(c,lesson,teacherId)?.coTeach&&(other.sessionId||c.sessionId||'pagi')===(lesson.sessionId||c.sessionId||'pagi')&&other.start===lesson.start&&other.end===lesson.end&&nameKey(other.classLabel)===nameKey(lesson.classLabel)&&nameKey(other.subject)===nameKey(lesson.subject);}
export function candidateReasons(c: Context, lesson: Lesson, teacherId: string, excluded = '', index=availability(c),allowPK=false,automatic=false): string[] {
  const reasons: string[] = [];
  if (!index.roster.has(teacherId)) return ['Guru tidak aktif dalam jadual ini.'];
  const extra=c.teachers.find(t=>t.id===teacherId)?.extra;
  if(extra){if(automatic&&!extra.autoSuggest)reasons.push('Guru tambahan ditetapkan untuk pilihan manual sahaja.');if(!extra.windows.some(w=>w.sessionId===(lesson.sessionId||c.sessionId||'pagi')&&w.day===(weekday(c.date)||7)&&w.start<=lesson.start&&w.end>=lesson.end))reasons.push('Di luar waktu tersedia guru tambahan.');}
  const policy=policyReason(c,teacherId,allowPK,index);if(policy)reasons.push(policy);
  if (teacherId === lesson.teacherId) reasons.push('Guru asal bagi kelas ini.');
  if (index.absences.get(teacherId)?.some(a => index.absenceOverlaps(a,lesson))) reasons.push('Tidak hadir dalam tempoh ini.');
  if (index.lessons.get(teacherId)?.some(l => overlaps(l.start, l.end, lesson.start, lesson.end)&&!sharedPartnerClass(c,lesson,l,teacherId))) reasons.push('Bertindih dengan kelas asal.');
  if (index.assignments.get(teacherId)?.some(a => {
    if (a.status !== 'AKTIF' || a.teacherId !== teacherId || a.id === excluded) return false;
    const other = index.byId.get(a.lessonId);
    return !other || overlaps(other.start, other.end, lesson.start, lesson.end);
  })) reasons.push('Bertindih dengan relief lain atau rujukan relief perlu disemak.');
  return reasons;
}
export function dayView(c: Context, index=availability(c)): DayView {
  const absences = c.absences.filter(a => a.status === 'AKTIF');
  const active = c.assignments.filter(a => a.status === 'AKTIF');
  const raw=c.lessons.filter(l=>l.day===weekday(c.date)&&absences.some(a=>a.teacherId===l.teacherId&&overlaps(a.start,a.end,l.start,l.end)));
  const groups:Lesson[][]=[];const seen=new Set<string>(),duplicates=new Set<string>();
  for(const l of raw){if(seen.has(l.id))continue;const group=[l,...raw.filter(o=>o.id!==l.id&&sharedPartnerClass(c,l,o,o.teacherId))];const existing=active.filter(a=>group.some(x=>x.id===a.lessonId));if(existing.length>1){for(const x of group)duplicates.add(x.id);groups.push([l]);seen.add(l.id);continue;}for(const x of group)seen.add(x.id);groups.push(group);}
  const tasks=groups.map(group=>{
    const assignment=active.find(a=>group.some(l=>l.id===a.lessonId))??null,l=group.find(l=>l.id===assignment?.lessonId)||group.slice().sort((a,b)=>a.id.localeCompare(b.id))[0];
    const original=group.map(l=>c.teachers.find(t=>t.id===l.teacherId)?.name??l.teacherId).join(' / ');
    const warnings=assignment?candidateReasons(c,l,assignment.teacherId,assignment.id,index,!!assignment.pkOverride):[];
    if(assignment&&assignment.originalId!==l.teacherId)warnings.push('Guru asal tidak sepadan dengan jadual.');if(duplicates.has(l.id))warnings.push('Terdapat lebih daripada satu penetapan untuk kelas bersama. Semak dengan AJK.');
    const partnerNames=c.teachers.filter(t=>partnerFor(c,l,t.id)).map(t=>t.name);
    return {...l,coveredLessonIds:group.map(x=>x.id),teacherIds:group.map(x=>x.teacherId),partnerNames,original,assignment,warnings,status:warnings.length?'SEMAK' as const:assignment?'DITETAPKAN' as const:'BELUM DITETAPKAN' as const};
  }).sort((a,b)=>a.start-b.start||a.original.localeCompare(b.original));
  const orphaned = active.filter(a => !tasks.some(t => t.id === a.lessonId));
  return { sessionId:c.sessionId, date: c.date, schoolName: c.schoolName, revision: revision(c), schedule: c.schedule, latestSchedule: c.latestSchedule, teachers: c.teachers,
    absences, tasks, orphaned, workloads:c.teachers.map(t=>({id:t.id,role:t.role||'BIASA',teaching:index.lessons.get(t.id)?.length||0,baseTeaching:index.lessons.get(t.id)?.filter(l=>!l.supplementary).length||0,supplementaryTeaching:index.lessons.get(t.id)?.filter(l=>l.supplementary).length||0,relief:index.assignments.get(t.id)?.length||0,week:c.history?.find(h=>h.id===t.id)?.week||0,month:c.history?.find(h=>h.id===t.id)?.month||0,blocked:policyReason(c,t.id,false,index)})), stats: { absent: absences.length, total: tasks.length, assigned: tasks.filter(t => t.status === 'DITETAPKAN').length,
      pending: tasks.filter(t => !t.assignment).length, warnings: tasks.filter(t => t.status === 'SEMAK').length + orphaned.length, activeAssignments: active.length } };
}
export function prepareAbsences(c: Context, entries: AbsenceInput[], email: string): Absence[] {
  assert(Array.isArray(entries) && entries.length > 0 && entries.length <= c.teachers.length, 'Senarai guru tidak sah.');
  const seen = new Set<string>();
  return entries.map(entry => {
    const teacher = c.teachers.find(t => t.id === entry.teacherId);
    assert(teacher, 'Guru tidak aktif pada tarikh ini.');
    assert(!seen.has(teacher.id) && !c.absences.some(a => a.teacherId === teacher.id && a.status === 'AKTIF'), `${teacher.name} sudah mempunyai rekod atau berulang dalam senarai.`, 409);
    seen.add(teacher.id);
    const start = minutes(entry.start), end = minutes(entry.end);
    assert(start < end, `${teacher.name} — masa tamat mesti selepas masa mula.`);
    const teachingToday=c.lessons.filter(l=>l.day===weekday(c.date));
    const scopedStart=Math.max(start,Math.min(...teachingToday.map(l=>l.start))),scopedEnd=Math.min(end,Math.max(...teachingToday.map(l=>l.end)));
    assert(!(c.allAssignments||c.assignments).some(a => {
      const l = (c.allLessons||c.lessons).find(l => l.id === a.lessonId);
      const sameSession=(a.sessionId||'pagi')===(c.sessionId||'pagi');
      return a.status === 'AKTIF' && a.teacherId === teacher.id && (!l || overlaps(sameSession?start:scopedStart,sameSession?end:scopedEnd,l.start,l.end));
    }), `${teacher.name} sudah menjadi guru ganti. Tukar atau batalkan relief yang terlibat dahulu.`, 409);
    return { id: crypto.randomUUID(), date: c.date, teacherId: teacher.id, teacherName: teacher.name, start, end, reason: text(entry.reason), status: 'AKTIF', createdBy: email };
  });
}
export function prepareAssignments(c: Context, entries: Choice[], email: string, replace = false,allowPK=false): Assignment[] {
  assert(c.schedule, 'Jadual belum diimport.');
  assert(Array.isArray(entries) && entries.length > 0 && entries.length <= c.lessons.length, 'Pilih sekurang-kurangnya satu penetapan.');
  const tasks = dayView(c).tasks;
  const seen = new Set<string>();
  const simulated = { ...c, assignments: [...c.assignments] };
  if (replace) {
    assert(entries.length === 1, 'Tukar penetapan satu waktu pada satu masa.');
    simulated.assignments = simulated.assignments.filter(a => a.lessonId !== entries[0].lessonId);
  }
  if(c.allAssignments)simulated.allAssignments=[...c.allAssignments.filter(a=>!replace||a.lessonId!==entries[0].lessonId)];
  const index=availability(simulated);
  return entries.map(entry => {
    const task = tasks.find(t => t.id === entry.lessonId);
    assert(task, 'Waktu ini tidak memerlukan relief. Muat semula.', 409);
    assert(!seen.has(task.id), 'Waktu berulang dalam kelompok.'); seen.add(task.id);
    assert(replace || !task.assignment, 'Waktu ini telah ditetapkan oleh pengguna lain. Muat semula.', 409);
    const teacher = c.teachers.find(t => t.id === entry.teacherId);
    assert(teacher, 'Guru ganti tidak aktif.');
    const override=entry.pkOverride?text(entry.pkOverride,300):'';
    assert(!override||(allowPK&&teacher.role==='PK'&&override.length>=10),'Pengecualian PK memerlukan pentadbir dan sebab sekurang-kurangnya 10 aksara.',403);
    const reasons = candidateReasons(simulated, task, teacher.id,'',index,!!override);
    assert(!reasons.length, `${teacher.name} (${clock(task.start)}–${clock(task.end)}) — ${reasons.join(' ')}`, 409);
    const result: Assignment = { coveredLessonIds:task.coveredLessonIds||[task.id],sessionId:c.sessionId,pkOverride:override,id: crypto.randomUUID(), date: c.date, scheduleId: task.sourceScheduleId||c.schedule!.id, lessonId: task.id, originalId: task.teacherId, original: task.original,
      teacherId: teacher.id, teacherName: teacher.name, note: text(entry.note, 500), status: 'AKTIF', createdBy: email };
    simulated.assignments.push(result);
    index.reserve(result);
    return result;
  });
}
export function suggest(c: Context,onlyIds?:string[]): Proposal {
  const index=availability(c),view = dayView(c,index);
  assert(c.schedule, 'Import jadual dahulu.');
  const choices: Choice[] = [], unavailable: string[] = [];
  const ordered = view.tasks.filter(t => !t.assignment&&(!onlyIds||(t.coveredLessonIds||[t.id]).some(id=>onlyIds.includes(id)))).map(t => ({ task: t, count: c.teachers.filter(teacher => !candidateReasons(c, t, teacher.id,'',index,false,true).length).length }))
    .sort((a,b)=>Number(c.teachers.some(t=>partnerFor(c,b.task,t.id)&&!candidateReasons(c,b.task,t.id,'',index,false,true).length))-Number(c.teachers.some(t=>partnerFor(c,a.task,t.id)&&!candidateReasons(c,a.task,t.id,'',index,false,true).length))||a.count-b.count||a.task.start-b.task.start||a.task.id.localeCompare(b.task.id));
  for (const { task } of ordered) {
    const count = (id: string) => index.assignments.get(id)?.length??0;
    const teaching = (id: string) => index.lessons.get(id)?.length??0;
    const available = c.teachers.filter(t => !candidateReasons(c, task, t.id,'',index,false,true).length)
      .sort((a, b) => Number(!!partnerFor(c,task,b.id))-Number(!!partnerFor(c,task,a.id))||count(a.id) - count(b.id) || (c.history?.find(h=>h.id===a.id)?.week||0)-(c.history?.find(h=>h.id===b.id)?.week||0) || teaching(a.id) - teaching(b.id) || a.name.localeCompare(b.name));
    const teacher = available[0];
    choices.push({ lessonId: task.id, teacherId: teacher?.id ?? '', note: '',recommendation:teacher?(partnerFor(c,task,teacher.id)?'Partner diutamakan':'Calon lain berdasarkan ketersediaan dan agihan'):'Tiada calon yang layak' });
    if (!teacher) unavailable.push(task.id);
    else index.reserve({ id: task.id, date: c.date, scheduleId: c.schedule.id, lessonId: task.id, originalId: task.teacherId, original: task.original, teacherId: teacher.id, teacherName: teacher.name, note: '', status: 'AKTIF', createdBy: '' });
  }
  choices.sort((a, b) => index.byId.get(a.lessonId)!.start - index.byId.get(b.lessonId)!.start);
  return { date: c.date, revision: view.revision, scheduleId: c.schedule.id, choices, unavailable };
}

export function prepareImport(request: ImportRequest, registry: Teacher[], seed: string): PreparedImport {
  assert(request.data && Array.isArray(request.data.teachers) && Array.isArray(request.data.rows), 'Format fail import tidak sah.');
  const { teachers: input, rows } = request.data;
  assert(input.length > 0 && input.length <= 500 && rows.length > 0 && rows.length <= 20000, 'Had import ialah 500 guru dan 20,000 waktu.');
  const label = text(request.label, 150); assert(label, 'Isi nama edisi jadual.');
  const effectiveOn = dateValue(request.effectiveOn);
  const teachers: Teacher[] = [], seenNames = new Set<string>(), used = new Set<string>(), mapped = new Map<string, string>();
  let newTeachers = 0, matched = 0;
  for (const entry of input) {
    const sourceId = text(entry.sourceId, 80), name = text(entry.name, 150), key = nameKey(name);
    assert(/^[\w-]+$/.test(sourceId) && name && !mapped.has(sourceId) && !seenNames.has(key), 'Nama atau ID sumber kosong/berganda.');
    seenNames.add(key);
    const exact = registry.filter(t => nameKey(t.name) === key);
    const target = request.mapping?.[sourceId] || (exact.length === 1 ? exact[0].id : registry.length === 0 ? 'NEW' : '');
    assert(target, `Padankan guru ${name} atau pilih Guru baharu.`);
    const id = target === 'NEW' ? `T-${seed.slice(0, 12)}-${sourceId}` : target;
    assert(target === 'NEW' || registry.some(t => t.id === target), `Padanan ${name} tidak sah.`);
    assert(!used.has(id), 'Dua guru dipadankan kepada identiti yang sama.'); used.add(id);
    if (target === 'NEW') newTeachers++; else matched++;
    teachers.push({ id, name, active: true }); mapped.set(sourceId, id);
  }
  const slots = new Set<string>();
  const lessons: Lesson[] = rows.map((row, index) => {
    const sourceId = String(row.guru_id ?? ''), teacherId = mapped.get(sourceId);
    const day = Number(row.hari_no), period = Number(row.waktu);
    assert(teacherId && Number.isInteger(day) && day >= 1 && day <= 5 && Number.isInteger(period) && period >= 1 && period <= 30, `Guru, hari atau waktu tidak sah pada baris ${index + 1}.`);
    const teacher = teachers.find(t => t.id === teacherId)!;
    assert(!row.nama_guru || nameKey(String(row.nama_guru)) === nameKey(teacher.name), `Nama guru tidak sepadan pada baris ${index + 1}.`);
    const days = ['','Isnin','Selasa','Rabu','Khamis','Jumaat'];
    assert(!row.hari || String(row.hari) === days[day], `Label hari tidak sepadan pada baris ${index + 1}.`);
    const start = minutes(row.masa_mula), end = minutes(row.masa_tamat);
    assert(start < end, 'Masa tamat mesti selepas masa mula.');
    const id = `${teacherId}-H${day}-W${period}${(request as ImportRequest & {sessionId?:string}).sessionId==='petang'?'-SPETANG':''}`;
    assert(!slots.has(id), `Waktu guru berganda pada baris ${index + 1}.`); slots.add(id);
    // aSc afternoon schedules may override a period's actual time per day/class.
    // The stored lesson interval and teacher/day overlap checks are authoritative.
    const subject = text(String(row.subjek_label ?? ''), 300), classLabel = text(String(row.kelas_label ?? ''), 300);
    assert(subject && classLabel, 'Subjek dan kelas perlu diisi.');
    return { id, teacherId, day, period, start, end, subject, classLabel, room: text(String(row.bilik_label ?? ''), 300), blockId: text(String(row.blok_id ?? ''), 150), page: text(String(row.halaman_pdf ?? ''), 20) };
  });
  const groups = new Map<string, Lesson[]>();
  for (const lesson of lessons) { const key = `${lesson.teacherId}-${lesson.day}`; const group = groups.get(key) ?? []; group.push(lesson); groups.set(key, group); }
  for (const group of groups.values()) {
    group.sort((a, b) => a.start - b.start);
    for (let i = 1; i < group.length; i++) assert(group[i].start >= group[i - 1].end, 'Masa pengajaran guru bertindih dalam fail.');
  }
  return { teachers, lessons, inactive: registry.filter(t => !used.has(t.id)), newTeachers, matched, label, effectiveOn };
}
