CREATE OR REPLACE FUNCTION bridge_legacy_absence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO session_absences(id,date,session_id,teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by,created_at,updated_at)
 VALUES(NEW.id,NEW.date,'pagi',NEW.teacher_id,NEW.teacher_name,NEW.start_min,NEW.end_min,NEW.reason,NEW.status,NEW.created_by,NEW.updated_by,NEW.created_at,NEW.updated_at)
 ON CONFLICT(id) DO UPDATE SET start_min=EXCLUDED.start_min,end_min=EXCLUDED.end_min,reason=EXCLUDED.reason,status=EXCLUDED.status,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at
 WHERE session_absences.session_id='pagi' AND session_absences.updated_at<=EXCLUDED.updated_at;
 RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER legacy_absence_bridge AFTER INSERT OR UPDATE ON absences FOR EACH ROW EXECUTE FUNCTION bridge_legacy_absence();
INSERT INTO session_absences(id,date,session_id,teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by,created_at,updated_at)
 SELECT id,date,'pagi',teacher_id,teacher_name,start_min,end_min,reason,status,created_by,updated_by,created_at,updated_at FROM absences
 ON CONFLICT(id) DO UPDATE SET start_min=EXCLUDED.start_min,end_min=EXCLUDED.end_min,reason=EXCLUDED.reason,status=EXCLUDED.status,updated_by=EXCLUDED.updated_by,updated_at=EXCLUDED.updated_at
 WHERE session_absences.session_id='pagi' AND session_absences.updated_at<=EXCLUDED.updated_at;
