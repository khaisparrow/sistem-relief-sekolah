export type Status = 'AKTIF' | 'BATAL';
export interface Teacher { id: string; name: string; active?: boolean }
export interface Schedule { id: string; label: string; effectiveOn: string; importedAt?: string }
export interface Lesson {
  id: string; teacherId: string; day: number; period: number; start: number; end: number;
  subject: string; classLabel: string; room: string; blockId: string; page: string;
}
export interface Absence {
  id: string; date: string; teacherId: string; teacherName: string; start: number; end: number;
  reason: string; status: Status; createdBy: string;
}
export interface Assignment {
  id: string; date: string; scheduleId: string; lessonId: string; originalId: string; original: string;
  teacherId: string; teacherName: string; note: string; status: Status; createdBy: string;
}
export interface Context {
  date: string; schoolName: string; schoolRevision: number; dayRevision: number;
  schedule: Schedule | null; latestSchedule: Schedule | null;
  teachers: Teacher[]; lessons: Lesson[]; absences: Absence[]; assignments: Assignment[];
}
export interface Task extends Lesson {
  original: string; assignment: Assignment | null; warnings: string[];
  status: 'DITETAPKAN' | 'BELUM DITETAPKAN' | 'SEMAK';
}
export interface DayView {
  date: string; schoolName: string; revision: string; schedule: Schedule | null; latestSchedule: Schedule | null;
  teachers: Teacher[]; absences: Absence[]; tasks: Task[]; orphaned: Assignment[];
  workloads: { id: string; teaching: number; relief: number }[];
  stats: { absent: number; total: number; assigned: number; pending: number; warnings: number; activeAssignments: number };
}
export interface AbsenceInput { teacherId: string; start: string; end: string; reason: string }
export interface Choice { lessonId: string; teacherId: string; note: string }
export interface Proposal { date: string; revision: string; scheduleId: string; choices: Choice[]; unavailable: string[] }
export interface Identity { email: string; role: 'admin' | 'coordinator'; local: boolean }
export interface ImportData { teachers: { sourceId: string; name: string }[]; rows: Record<string, unknown>[] }
export interface ImportRequest { data: ImportData; label: string; effectiveOn: string; mapping: Record<string, string> }
export interface PreparedImport {
  teachers: Teacher[]; lessons: Lesson[]; inactive: Teacher[];
  newTeachers: number; matched: number; label: string; effectiveOn: string;
}
export const REASONS = ['JADUAL ANJAL','MESY(DALAMAN)','MESY(PPD)','MESY(KPM)','MESY(LAIN-LAIN)','CRK','MC','URUSAN ANAK','PINDAH','PENGURUSAN KELAS','BENGKEL(DLMAN)','MESY(PENGURUSAN)','SPM','LEWAT','APPT. HOSPITAL','CUTI BERSALIN','CUTI KUARANTIN','URUSAN PERIBADI','AKTIVITI KOKURIKULUM','HAJI/UMRAH/KEAGAMAAN','UJIAN LISAN/MENDENGAR','UTQH / UAS','CTRK','AKTIVITI SEKOLAH'];
