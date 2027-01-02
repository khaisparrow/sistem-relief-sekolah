CREATE TABLE IF NOT EXISTS supplementary_entries (
 id text PRIMARY KEY, session_id text NOT NULL CHECK(session_id IN ('pagi','petang')),
 teacher_id text NOT NULL REFERENCES teachers(id), day integer NOT NULL CHECK(day BETWEEN 1 AND 5),
 start_min integer NOT NULL CHECK(start_min BETWEEN 0 AND 1439),
 end_min integer NOT NULL CHECK(end_min>start_min AND end_min<=1439),
 period_count integer NOT NULL CHECK(period_count BETWEEN 1 AND 12),
 subject text NOT NULL, class_label text NOT NULL, room text NOT NULL DEFAULT '',
 active_until date NOT NULL, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((end_min-start_min)%period_count=0)
);
CREATE TABLE IF NOT EXISTS supplementary_sets (
 id text PRIMARY KEY, session_id text NOT NULL CHECK(session_id IN ('pagi','petang')),
 effective_on date NOT NULL, entry_ids text[] NOT NULL, created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supplementary_effective ON supplementary_sets(session_id,effective_on DESC,created_at DESC,id DESC);
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS supplementary_entry_id text REFERENCES supplementary_entries(id);
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS is_supplementary boolean NOT NULL DEFAULT false;
