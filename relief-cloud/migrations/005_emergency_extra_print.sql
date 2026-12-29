ALTER TABLE assignments ADD COLUMN IF NOT EXISTS batch_id text;
CREATE INDEX IF NOT EXISTS assignments_batch ON assignments(batch_id) WHERE batch_id IS NOT NULL;
ALTER TABLE mutation_receipts ADD COLUMN IF NOT EXISTS result_json jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS extra_teacher_versions (
 teacher_id text NOT NULL REFERENCES teachers(id),effective_on date NOT NULL,active_until date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('KAUNSELOR','PRAKTIKUM','LAIN')),enabled boolean NOT NULL DEFAULT true,
 auto_suggest boolean NOT NULL DEFAULT false,sessions text[] NOT NULL,
 windows jsonb NOT NULL DEFAULT '[]',version integer NOT NULL DEFAULT 1,
 updated_by text NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(teacher_id,effective_on),CHECK(active_until>=effective_on)
);
