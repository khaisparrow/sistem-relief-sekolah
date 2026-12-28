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
export function availability(c:Context) {
  const roster=new Set(c.teachers.map(t=>t.id)),byId=new Map(c.lessons.map(l=>[l.id,l]));
  const lessons=new Map<string,Lesson[]>(),absences=new Map<string,Absence[]>(),assignments=new Map<string,Assignment[]>();
  for(const l of c.lessons)if(l.day===weekday(c.date))lessons.set(l.teacherId,[...(lessons.get(l.teacherId)||[]),l]);
  for(const a of c.absences)if(a.status==='AKTIF')absences.set(a.teacherId,[...(absences.get(a.teacherId)||[]),a]);
  const reserve=(a:Assignment)=>assignments.set(a.teacherId,[...(assignments.get(a.teacherId)||[]),a]);
  for(const a of c.assignments)if(a.status==='AKTIF')reserve(a);
  return {roster,byId,lessons,absences,assignments,reserve};
}
export function candidateReasons(c: Context, lesson: Lesson, teacherId: string, excluded = '', index=availability(c)): string[] {
  const reasons: string[] = [];
  if (!index.roster.has(teacherId)) return ['Guru tidak aktif dalam jadual ini.'];
  if (teacherId === lesson.teacherId) reasons.push('Guru asal bagi kelas ini.');
  if (index.absences.get(teacherId)?.some(a => overlaps(a.start, a.end, lesson.start, lesson.end))) reasons.push('Tidak hadir dalam tempoh ini.');
  if (index.lessons.get(teacherId)?.some(l => overlaps(l.start, l.end, lesson.start, lesson.end))) reasons.push('Bertindih dengan kelas asal.');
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
  const tasks = c.lessons.filter(l => l.day === weekday(c.date) && absences.some(a => a.teacherId === l.teacherId && overlaps(a.start, a.end, l.start, l.end))).map(l => {
    const assignment = active.find(a => a.lessonId === l.id) ?? null;
    const warnings = assignment ? candidateReasons(c, l, assignment.teacherId, assignment.id,index) : [];
    if (assignment && assignment.originalId !== l.teacherId) warnings.push('Guru asal tidak sepadan dengan jadual.');
    return { ...l, original: c.teachers.find(t => t.id === l.teacherId)?.name ?? l.teacherId, assignment, warnings,
      status: warnings.length ? 'SEMAK' as const : assignment ? 'DITETAPKAN' as const : 'BELUM DITETAPKAN' as const };
  }).sort((a, b) => a.start - b.start || a.original.localeCompare(b.original));
  const orphaned = active.filter(a => !tasks.some(t => t.id === a.lessonId));
  return { date: c.date, schoolName: c.schoolName, revision: revision(c), schedule: c.schedule, latestSchedule: c.latestSchedule, teachers: c.teachers,
    absences, tasks, orphaned, workloads: c.teachers.map(t => ({ id: t.id, teaching: c.lessons.filter(l => l.teacherId === t.id && l.day === weekday(c.date)).length, relief: active.filter(a => a.teacherId === t.id).length })), stats: { absent: absences.length, total: tasks.length, assigned: tasks.filter(t => t.status === 'DITETAPKAN').length,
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
    assert(!c.assignments.some(a => {
      const l = c.lessons.find(l => l.id === a.lessonId);
      return a.status === 'AKTIF' && a.teacherId === teacher.id && (!l || overlaps(start, end, l.start, l.end));
    }), `${teacher.name} sudah menjadi guru ganti. Tukar atau batalkan relief yang terlibat dahulu.`, 409);
    return { id: crypto.randomUUID(), date: c.date, teacherId: teacher.id, teacherName: teacher.name, start, end, reason: text(entry.reason), status: 'AKTIF', createdBy: email };
  });
}
export function prepareAssignments(c: Context, entries: Choice[], email: string, replace = false): Assignment[] {
  assert(c.schedule, 'Jadual belum diimport.');
  assert(Array.isArray(entries) && entries.length > 0 && entries.length <= c.lessons.length, 'Pilih sekurang-kurangnya satu penetapan.');
  const tasks = dayView(c).tasks;
  const seen = new Set<string>();
  const simulated = { ...c, assignments: [...c.assignments] };
  if (replace) {
    assert(entries.length === 1, 'Tukar penetapan satu waktu pada satu masa.');
    simulated.assignments = simulated.assignments.filter(a => a.lessonId !== entries[0].lessonId);
  }
  const index=availability(simulated);
  return entries.map(entry => {
    const task = tasks.find(t => t.id === entry.lessonId);
    assert(task, 'Waktu ini tidak memerlukan relief. Muat semula.', 409);
    assert(!seen.has(task.id), 'Waktu berulang dalam kelompok.'); seen.add(task.id);
    assert(replace || !task.assignment, 'Waktu ini telah ditetapkan oleh pengguna lain. Muat semula.', 409);
    const teacher = c.teachers.find(t => t.id === entry.teacherId);
    assert(teacher, 'Guru ganti tidak aktif.');
    const reasons = candidateReasons(simulated, task, teacher.id,'',index);
    assert(!reasons.length, `${teacher.name} (${clock(task.start)}–${clock(task.end)}) — ${reasons.join(' ')}`, 409);
    const result: Assignment = { id: crypto.randomUUID(), date: c.date, scheduleId: c.schedule!.id, lessonId: task.id, originalId: task.teacherId, original: task.original,
      teacherId: teacher.id, teacherName: teacher.name, note: text(entry.note, 500), status: 'AKTIF', createdBy: email };
    simulated.assignments.push(result);
    index.reserve(result);
    return result;
  });
}
export function suggest(c: Context): Proposal {
  const index=availability(c),view = dayView(c,index);
  assert(c.schedule, 'Import jadual dahulu.');
  const choices: Choice[] = [], unavailable: string[] = [];
  const ordered = view.tasks.filter(t => !t.assignment).map(t => ({ task: t, count: c.teachers.filter(teacher => !candidateReasons(c, t, teacher.id,'',index).length).length }))
    .sort((a, b) => a.count - b.count || a.task.start - b.task.start || a.task.id.localeCompare(b.task.id));
  for (const { task } of ordered) {
    const count = (id: string) => index.assignments.get(id)?.length??0;
    const teaching = (id: string) => index.lessons.get(id)?.length??0;
    const available = c.teachers.filter(t => !candidateReasons(c, task, t.id,'',index).length)
      .sort((a, b) => count(a.id) - count(b.id) || teaching(a.id) - teaching(b.id) || a.name.localeCompare(b.name));
    const teacher = available[0];
    choices.push({ lessonId: task.id, teacherId: teacher?.id ?? '', note: '' });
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
  const slots = new Set<string>(), times = new Map<number, string>();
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
    const id = `${teacherId}-H${day}-W${period}`;
    assert(!slots.has(id), `Waktu guru berganda pada baris ${index + 1}.`); slots.add(id);
    const time = `${start}-${end}`;
    assert(!times.has(period) || times.get(period) === time, `Masa bagi waktu ${period} tidak seragam.`); times.set(period, time);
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
