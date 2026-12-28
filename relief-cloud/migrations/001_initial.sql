CREATE TABLE IF NOT EXISTS school (
  id integer PRIMARY KEY CHECK (id = 1),
  name text NOT NULL DEFAULT 'Sistem Relief Sekolah',
  revision bigint NOT NULL DEFAULT 0
);
INSERT INTO school (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS teachers (
  id text PRIMARY KEY, name text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS schedules (
  id text PRIMARY KEY, label text NOT NULL, effective_on date NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(), created_by text NOT NULL
);
CREATE INDEX IF NOT EXISTS schedules_effective ON schedules(effective_on DESC, imported_at DESC);
CREATE TABLE IF NOT EXISTS schedule_teachers (
  schedule_id text NOT NULL REFERENCES schedules(id), teacher_id text NOT NULL REFERENCES teachers(id),
  display_name text NOT NULL, PRIMARY KEY(schedule_id,teacher_id)
);
CREATE TABLE IF NOT EXISTS lessons (
  schedule_id text NOT NULL REFERENCES schedules(id), id text NOT NULL,
  teacher_id text NOT NULL REFERENCES teachers(id), day integer NOT NULL CHECK(day BETWEEN 1 AND 5),
  period integer NOT NULL CHECK(period BETWEEN 1 AND 30),
  start_min integer NOT NULL CHECK(start_min BETWEEN 0 AND 1439),
  end_min integer NOT NULL CHECK(end_min > start_min AND end_min <= 1439),
  subject text NOT NULL, class_label text NOT NULL, room text NOT NULL DEFAULT '',
  block_id text NOT NULL DEFAULT '', page text NOT NULL DEFAULT '',
  PRIMARY KEY(schedule_id,id), UNIQUE(schedule_id,teacher_id,day,period)
);
CREATE TABLE IF NOT EXISTS absences (
  id text PRIMARY KEY, date date NOT NULL, teacher_id text NOT NULL REFERENCES teachers(id),
  teacher_name text NOT NULL, start_min integer NOT NULL CHECK(start_min BETWEEN 0 AND 1439),
  end_min integer NOT NULL CHECK(end_min > start_min AND end_min <= 1439),
  reason text NOT NULL DEFAULT '' CHECK(length(reason)<=300),
  status text NOT NULL DEFAULT 'AKTIF' CHECK(status IN ('AKTIF','BATAL')),
  created_by text NOT NULL, updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_absence ON absences(date,teacher_id) WHERE status='AKTIF';
CREATE INDEX IF NOT EXISTS absences_date ON absences(date);
CREATE TABLE IF NOT EXISTS assignments (
  id text PRIMARY KEY, date date NOT NULL, schedule_id text NOT NULL,
  lesson_id text NOT NULL, original_id text NOT NULL REFERENCES teachers(id), original_name text NOT NULL,
  teacher_id text NOT NULL REFERENCES teachers(id), teacher_name text NOT NULL,
  note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
  status text NOT NULL DEFAULT 'AKTIF' CHECK(status IN ('AKTIF','BATAL')),
  created_by text NOT NULL, updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(schedule_id,lesson_id) REFERENCES lessons(schedule_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_assignment ON assignments(date,lesson_id) WHERE status='AKTIF';
CREATE INDEX IF NOT EXISTS assignments_date ON assignments(date,status);
CREATE TABLE IF NOT EXISTS daily_revisions (date date PRIMARY KEY, revision bigint NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit_events (
  id text PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor text NOT NULL,
  action text NOT NULL, date date, details jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS mutation_receipts (
  key text PRIMARY KEY, actor text NOT NULL, operation text NOT NULL, payload_hash text NOT NULL,
  date date NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
