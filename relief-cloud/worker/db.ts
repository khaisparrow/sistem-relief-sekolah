import { Pool } from '@neondatabase/serverless';
import type { Context } from '../shared/model';

export interface QueryResult<T> { rows: T[] }
export interface SqlClient { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>> }
export interface Database {
  read<T>(fn: (client: SqlClient) => Promise<T>): Promise<T>;
  transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T>;
}
export function neonDatabase(connectionString: string): Database {
  async function connect<T>(fn: (client: SqlClient) => Promise<T>, transaction: boolean): Promise<T> {
    const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 });
    try {
      const client = await pool.connect();
      try {
        if (transaction) {
          await client.query('BEGIN');
          await client.query("SET LOCAL lock_timeout = '8s'");
          await client.query("SET LOCAL statement_timeout = '20s'");
        }
        try {
          const result = await fn(client as SqlClient);
          if (transaction) await client.query('COMMIT');
          return result;
        } catch (error) {
          if (transaction) await client.query('ROLLBACK');
          throw error;
        }
      } finally { client.release(); }
    } finally { await pool.end(); }
  }
  return { read: fn => connect(fn, false), transaction: fn => connect(fn, true) };
}

// A single snapshot includes both sessions for collision checks; the view remains scoped.
export async function context(client: SqlClient,date:string,sessionId='pagi'):Promise<Context>{
 const result=await client.query<{value:Context}>(`
 WITH effective AS (SELECT DISTINCT ON(session_id) * FROM schedules WHERE NOT is_supplementary AND effective_on<=$1::date ORDER BY session_id,effective_on DESC,imported_at DESC,id DESC),
 chosen AS (SELECT * FROM effective WHERE session_id=$2),
 latest AS (SELECT * FROM schedules WHERE NOT is_supplementary AND session_id=$2 ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1),
 base_staff AS (SELECT st.teacher_id AS id,st.display_name AS name,COALESCE(r.role,'BIASA') AS role,(r.role IS NOT NULL) AS confirmed FROM schedule_teachers st LEFT JOIN LATERAL (SELECT role FROM teacher_role_history WHERE teacher_id=st.teacher_id AND effective_on<=$1::date ORDER BY effective_on DESC LIMIT 1) r ON true WHERE st.schedule_id=(SELECT id FROM chosen)),
 extras AS (SELECT DISTINCT ON(teacher_id) * FROM extra_teacher_versions WHERE effective_on<=$1::date ORDER BY teacher_id,effective_on DESC),
 staff AS (SELECT id,name,role,confirmed,NULL::jsonb AS extra FROM base_staff UNION ALL SELECT t.id,t.name,COALESCE(r.role,'BIASA'),(r.role IS NOT NULL),jsonb_build_object('kind',e.kind,'autoSuggest',e.auto_suggest,'windows',e.windows) FROM teachers t JOIN extras e ON e.teacher_id=t.id LEFT JOIN LATERAL(SELECT role FROM teacher_role_history WHERE teacher_id=t.id AND effective_on<=$1::date ORDER BY effective_on DESC LIMIT 1) r ON true WHERE e.enabled AND e.active_until>=$1::date AND $2=ANY(e.sessions) AND NOT EXISTS(SELECT 1 FROM base_staff b WHERE b.id=t.id)),
 active_supplements AS (SELECT DISTINCT ON(session_id) * FROM supplementary_sets WHERE effective_on<=$1::date ORDER BY session_id,effective_on DESC,created_at DESC,id DESC),
 all_lessons AS (
 SELECT l.*,e.session_id FROM lessons l JOIN effective e ON e.id=l.schedule_id WHERE l.day=extract(isodow FROM $1::date)::int AND l.supplementary_entry_id IS NULL
 UNION ALL
 SELECT l.*,se.session_id FROM lessons l JOIN supplementary_entries se ON se.id=l.supplementary_entry_id JOIN active_supplements ss ON ss.session_id=se.session_id WHERE l.day=extract(isodow FROM $1::date)::int AND se.id=ANY(ss.entry_ids) AND se.active_until>=$1::date AND EXISTS(SELECT 1 FROM schedule_teachers st JOIN effective e ON e.id=st.schedule_id WHERE e.session_id=se.session_id AND st.teacher_id=se.teacher_id)),
 lesson_json AS (SELECT session_id,jsonb_build_object('id',id,'sourceScheduleId',schedule_id,'supplementary',(supplementary_entry_id IS NOT NULL),'sessionId',session_id,'teacherId',teacher_id,'day',day,'period',period,'start',start_min,'end',end_min,'subject',subject,'classLabel',class_label,'room',room,'blockId',block_id,'page',page) AS item FROM all_lessons),
 absence_json AS (SELECT session_id,jsonb_build_object('id',id,'sessionId',session_id,'date',date::text,'teacherId',teacher_id,'teacherName',teacher_name,'start',start_min,'end',end_min,'reason',reason,'status',status,'createdBy',created_by) AS item FROM session_absences WHERE date=$1::date),
 assignment_json AS (SELECT session_id,jsonb_build_object('id',id,'coveredLessonIds',covered_lesson_ids,'mmi',(SELECT snapshot FROM assignment_mmi m WHERE m.assignment_id=assignments.id),'mmiVersion',COALESCE((SELECT version FROM assignment_mmi m WHERE m.assignment_id=assignments.id),0),'sessionId',session_id,'pkOverride',pk_override,'batchId',batch_id,'date',date::text,'scheduleId',schedule_id,'lessonId',lesson_id,'originalId',original_id,'original',original_name,'teacherId',teacher_id,'teacherName',teacher_name,'note',note,'status',status,'createdBy',created_by) AS item FROM assignments WHERE date=$1::date),
 history AS (SELECT teacher_id,count(*) FILTER(WHERE date>=date_trunc('week',$1::date)::date AND date<date_trunc('week',$1::date)::date+7)::int AS week,count(*) FILTER(WHERE date>=date_trunc('month',$1::date)::date AND date<(date_trunc('month',$1::date)+interval '1 month')::date)::int AS month FROM assignments WHERE status='AKTIF' AND date>=LEAST(date_trunc('week',$1::date),date_trunc('month',$1::date))::date AND date<GREATEST(date_trunc('week',$1::date)+interval '7 days',date_trunc('month',$1::date)+interval '1 month')::date GROUP BY teacher_id)
 SELECT jsonb_build_object('date',$1::text,'sessionId',$2::text,'schoolName',s.name,'schoolRevision',s.revision,
 'partners',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.rule_id,'teacherA',p.teacher_a,'teacherB',p.teacher_b,'subject',p.subject,'classLabel',p.class_label,'coTeach',p.co_teach,'sessionId',p.session_id)) FROM (SELECT DISTINCT ON(rule_id) * FROM teaching_partner_versions WHERE effective_on<=$1::date AND session_id=$2 ORDER BY rule_id,effective_on DESC) p WHERE p.enabled AND p.active_until>=$1::date),'[]'::jsonb),
 'policyEffectiveOn',(SELECT effective_on::text FROM school_relief_policy WHERE id=1),
 'dayRevision',COALESCE((SELECT revision FROM daily_revisions WHERE date=$1::date),0),
 'schedule',(SELECT jsonb_build_object('id',id,'label',label,'effectiveOn',effective_on::text,'importedAt',imported_at) FROM chosen),
 'latestSchedule',(SELECT jsonb_build_object('id',id,'label',label,'effectiveOn',effective_on::text,'importedAt',imported_at) FROM latest),
 'teachers',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'roleConfirmed',confirmed,'extra',extra) ORDER BY name) FROM staff),'[]'::jsonb),
 'allLessons',COALESCE((SELECT jsonb_agg(item) FROM lesson_json),'[]'::jsonb),
 'allAbsences',COALESCE((SELECT jsonb_agg(item) FROM absence_json),'[]'::jsonb),
 'allAssignments',COALESCE((SELECT jsonb_agg(item) FROM assignment_json),'[]'::jsonb),
 'history',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',teacher_id,'week',week,'month',month)) FROM history),'[]'::jsonb)) AS value FROM school s WHERE s.id=1`,[date,sessionId]);
 if(!result.rows[0])throw new Error('Jalankan migrasi pangkalan data dahulu.');const c=result.rows[0].value;c.lessons=c.allLessons!.filter(l=>l.sessionId===sessionId);c.absences=c.allAbsences!.filter(a=>a.sessionId===sessionId);c.assignments=c.allAssignments!.filter(a=>a.sessionId===sessionId);return c;
}
