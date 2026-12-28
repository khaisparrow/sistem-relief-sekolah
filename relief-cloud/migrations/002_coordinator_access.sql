CREATE TABLE IF NOT EXISTS app_access_state (
  id integer PRIMARY KEY CHECK(id=1), initialized boolean NOT NULL DEFAULT false
);
INSERT INTO app_access_state(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS coordinator_access (
  email text PRIMARY KEY CHECK(email=lower(trim(email)) AND length(email)<=254),
  active boolean NOT NULL DEFAULT true, version integer NOT NULL DEFAULT 1,
  created_by text NOT NULL, updated_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
