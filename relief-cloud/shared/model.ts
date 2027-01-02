export type Status = 'AKTIF' | 'BATAL';
export type SessionId='pagi'|'petang';
export type TeacherRole='BIASA'|'GKMP'|'KAUNSELOR'|'PK';
export interface AvailableWindow {sessionId:SessionId;day:number;start:number;end:number}
export interface ExtraConfig {kind:'KAUNSELOR'|'PRAKTIKUM'|'LAIN';autoSuggest:boolean;windows:AvailableWindow[]}
export interface Teacher { id: string; name: string; active?: boolean; role?:TeacherRole; roleConfirmed?:boolean;extra?:ExtraConfig }
export interface Schedule { id: string; label: string; effectiveOn: string; importedAt?: string }
export interface Lesson {
  sessionId?:SessionId; supplementary?:boolean; sourceScheduleId?:string;
  id: string; teacherId: string; day: number; period: number; start: number; end: number;
  subject: string; classLabel: string; room: string; blockId: string; page: string;
}
export interface Absence {
  sessionId?:SessionId;
  id: string; date: string; teacherId: string; teacherName: string; start: number; end: number;
  reason: string; status: Status; createdBy: string;
}
export interface Assignment {
  coveredLessonIds?:string[];mmi?:MmiMaterial|null;mmiVersion?:number;sessionId?:SessionId; pkOverride?:string; batchId?:string;
  id: string; date: string; scheduleId: string; lessonId: string; originalId: string; original: string;
  teacherId: string; teacherName: string; note: string; status: Status; createdBy: string;
}
export interface Context {
  partners?:PartnerRule[];sessionId?:SessionId; policyEffectiveOn?:string; allLessons?:Lesson[]; allAssignments?:Assignment[]; allAbsences?:Absence[]; history?:{id:string;week:number;month:number}[];
  date: string; schoolName: string; schoolRevision: number; dayRevision: number;
  schedule: Schedule | null; latestSchedule: Schedule | null;
  teachers: Teacher[]; lessons: Lesson[]; absences: Absence[]; assignments: Assignment[];
}
export interface Task extends Lesson {
  coveredLessonIds?:string[];teacherIds?:string[];partnerNames?:string[];original: string; assignment: Assignment | null; warnings: string[];
  status: 'DITETAPKAN' | 'BELUM DITETAPKAN' | 'SEMAK';
}
export interface DayView {
  sessionId?:SessionId;
  date: string; schoolName: string; revision: string; schedule: Schedule | null; latestSchedule: Schedule | null;
  teachers: Teacher[]; absences: Absence[]; tasks: Task[]; orphaned: Assignment[];
  workloads: { id: string; teaching: number; baseTeaching?:number; supplementaryTeaching?:number; relief: number; week?:number; month?:number; role?:TeacherRole; blocked?:string }[];
  stats: { absent: number; total: number; assigned: number; pending: number; warnings: number; activeAssignments: number };
}
export interface AbsenceInput { teacherId: string; start: string; end: string; reason: string }
export interface Choice { lessonId: string; teacherId: string; note: string; pkOverride?:string;recommendation?:string }
export interface Proposal { date: string; revision: string; scheduleId: string; choices: Choice[]; unavailable: string[] }
export interface Identity { email: string; role: 'admin' | 'coordinator'; local: boolean }
export interface ImportData { teachers: { sourceId: string; name: string }[]; rows: Record<string, unknown>[] }
export interface ImportRequest { data: ImportData; label: string; effectiveOn: string; mapping: Record<string, string> }
export interface PreparedImport {
  teachers: Teacher[]; lessons: Lesson[]; inactive: Teacher[];
  newTeachers: number; matched: number; label: string; effectiveOn: string;
}
export interface EmergencyPreview {token:string;revision:string;teacherName:string;existingAbsence:boolean;start:string;end:string;newLessons:Lesson[];affected:{id:string;lessonId:string;sessionId:string;teacherName:string;classLabel:string;subject:string;start:number;end:number}[]}
export interface EmergencyResult {pendingLessonIds:string[];affectedSessions:string[];cancelledAssignmentIds:string[];absenceId:string}
export interface PrintRequest {mode:'all'|'batch'|'selected';batchId?:string;ids?:string[];teacherId?:string}
export interface PrintReport {day:DayView;scopeLabel:string}
export const REASONS = ['JADUAL ANJAL','MESY(DALAMAN)','MESY(PPD)','MESY(KPM)','MESY(LAIN-LAIN)','CRK','MC','URUSAN ANAK','PINDAH','PENGURUSAN KELAS','BENGKEL(DLMAN)','MESY(PENGURUSAN)','SPM','LEWAT','APPT. HOSPITAL','CUTI BERSALIN','CUTI KUARANTIN','URUSAN PERIBADI','AKTIVITI KOKURIKULUM','HAJI/UMRAH/KEAGAMAAN','UJIAN LISAN/MENDENGAR','UTQH / UAS','CTRK','AKTIVITI SEKOLAH'];

export interface PartnerRule {id:string;effectiveOn:string;activeUntil:string;sessionId:SessionId;teacherA:string;teacherB:string;subject:string;classLabel:string;coTeach:boolean;enabled:boolean;version:number}
export interface MmiMaterial {id:string;title:string;subject:string;levels:number[];duration:number;instructions:string;url:string;enabled:boolean;version:number}
export interface PortalDuty {supplementary?:boolean;id:string;start:number;end:number;period:number;classLabel:string;subject:string;room:string;original:string;note:string;mmi:MmiMaterial|null;warning:boolean}
export interface PortalDay {schoolName:string;teacherName:string;date:string;sessionId:SessionId;duties:PortalDuty[];revision:string}
