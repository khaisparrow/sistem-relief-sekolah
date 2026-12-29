ALTER TABLE schedules ADD COLUMN IF NOT EXISTS session_id text NOT NULL DEFAULT 'pagi' CHECK(session_id IN ('pagi','petang'));
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS session_id text NOT NULL DEFAULT 'pagi' CHECK(session_id IN ('pagi','petang'));
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS pk_override text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS schedules_session_effective ON schedules(session_id,effective_on DESC,imported_at DESC);
CREATE INDEX IF NOT EXISTS assignments_session_date ON assignments(session_id,date,status);
CREATE TABLE IF NOT EXISTS session_absences (
 id text PRIMARY KEY, date date NOT NULL, session_id text NOT NULL DEFAULT 'pagi' CHECK(session_id IN ('pagi','petang')),
 teacher_id text NOT NULL REFERENCES teachers(id),teacher_name text NOT NULL,
 start_min integer NOT NULL CHECK(start_min BETWEEN 0 AND 1439),end_min integer NOT NULL CHECK(end_min>start_min AND end_min<=1439),
 reason text NOT NULL DEFAULT '' CHECK(length(reason)<=300),status text NOT NULL DEFAULT 'AKTIF' CHECK(status IN ('AKTIF','BATAL')),
 created_by text NOT NULL,updated_by text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS session_active_absence ON session_absences(date,session_id,teacher_id) WHERE status='AKTIF';
CREATE INDEX IF NOT EXISTS session_absences_date ON session_absences(date,session_id);
INSERT INTO session_absences(id,date,teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by,created_at,updated_at)
 SELECT id,date,teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by,created_at,updated_at FROM absences ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS teacher_role_history (
 teacher_id text NOT NULL REFERENCES teachers(id), effective_on date NOT NULL,
 role text NOT NULL CHECK(role IN ('BIASA','GKMP','KAUNSELOR','PK')),version integer NOT NULL DEFAULT 1,
 updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(teacher_id,effective_on)
);
CREATE TABLE IF NOT EXISTS school_relief_policy (id integer PRIMARY KEY CHECK(id=1),effective_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
INSERT INTO school_relief_policy(id) VALUES(1) ON CONFLICT DO NOTHING;
