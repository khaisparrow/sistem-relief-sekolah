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

// One SQL statement provides a consistent view, including the timetable effective on this date.
export async function context(client: SqlClient, date: string): Promise<Context> {
  const result = await client.query<{ value: Context }>(`
    WITH chosen AS (SELECT * FROM schedules WHERE effective_on <= $1::date ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1),
    latest AS (SELECT * FROM schedules ORDER BY effective_on DESC,imported_at DESC,id DESC LIMIT 1)
    SELECT jsonb_build_object(
      'date',$1::text,'schoolName',s.name,'schoolRevision',s.revision,
      'dayRevision',COALESCE((SELECT revision FROM daily_revisions WHERE date=$1::date),0),
      'schedule',(SELECT jsonb_build_object('id',id,'label',label,'effectiveOn',effective_on::text,'importedAt',imported_at) FROM chosen),
      'latestSchedule',(SELECT jsonb_build_object('id',id,'label',label,'effectiveOn',effective_on::text,'importedAt',imported_at) FROM latest),
      'teachers',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',teacher_id,'name',display_name) ORDER BY display_name) FROM schedule_teachers WHERE schedule_id=(SELECT id FROM chosen)),'[]'::jsonb),
      'lessons',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'teacherId',teacher_id,'day',day,'period',period,'start',start_min,'end',end_min,'subject',subject,'classLabel',class_label,'room',room,'blockId',block_id,'page',page)) FROM lessons WHERE schedule_id=(SELECT id FROM chosen)),'[]'::jsonb),
      'absences',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'date',date::text,'teacherId',teacher_id,'teacherName',teacher_name,'start',start_min,'end',end_min,'reason',reason,'status',status,'createdBy',created_by) ORDER BY teacher_name) FROM absences WHERE date=$1::date),'[]'::jsonb),
      'assignments',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'date',date::text,'scheduleId',schedule_id,'lessonId',lesson_id,'originalId',original_id,'original',original_name,'teacherId',teacher_id,'teacherName',teacher_name,'note',note,'status',status,'createdBy',created_by)) FROM assignments WHERE date=$1::date),'[]'::jsonb)
    ) AS value FROM school s WHERE s.id=1`, [date]);
  if (!result.rows[0]) throw new Error('Jalankan migrasi pangkalan data dahulu.');
  return result.rows[0].value;
}
