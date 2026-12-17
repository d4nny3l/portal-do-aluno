-- Apply ONLY to dedicated synthetic question D1, after the accepted catalog and composer migrations.
-- qed:statement
CREATE TABLE qed_witnesses (
 id TEXT PRIMARY KEY, institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL,
 item_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 digest TEXT NOT NULL CHECK(length(digest)=64), authority TEXT NOT NULL CHECK(authority='salta-synthetic-rights-fixture-v1'),
 FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qed:statement
CREATE TRIGGER qed_witness_no_replace BEFORE INSERT ON qed_witnesses WHEN EXISTS(
 SELECT 1 FROM qed_witnesses WHERE id=NEW.id
) BEGIN SELECT RAISE(ABORT,'immutable rights witness'); END;
-- qed:statement
CREATE TRIGGER qed_witness_no_update BEFORE UPDATE ON qed_witnesses BEGIN SELECT RAISE(ABORT,'immutable rights witness'); END;
-- qed:statement
CREATE TRIGGER qed_witness_no_delete BEFORE DELETE ON qed_witnesses BEGIN SELECT RAISE(ABORT,'immutable rights witness'); END;
-- qed:statement
CREATE TABLE qed_events (
 institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, item_id TEXT NOT NULL,
 seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 100), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 100),
 action TEXT NOT NULL CHECK(action IN ('draft','review','publish','withdraw')),
 affected_revision INTEGER NOT NULL CHECK(affected_revision BETWEEN 1 AND 100),
 actor_id TEXT NOT NULL REFERENCES qac_principals(id), request_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64), digest TEXT NOT NULL CHECK(length(digest)=64),
 witness TEXT REFERENCES qed_witnesses(id),
 question TEXT NOT NULL CHECK(json_valid(question) AND length(question)<=24000),
 projection TEXT NOT NULL CHECK(json_valid(projection) AND length(projection)<=16000),
 terms TEXT NOT NULL CHECK(json_valid(terms) AND json_type(terms)='array' AND json_array_length(terms)<=64),
 PRIMARY KEY(institution_id,class_id,period_id,item_id,seq),
 UNIQUE(institution_id,class_id,period_id,request_id),
 FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qed:statement
CREATE TRIGGER qed_event_no_replace BEFORE INSERT ON qed_events WHEN EXISTS(
 SELECT 1 FROM qed_events e WHERE e.institution_id=NEW.institution_id AND e.class_id=NEW.class_id AND e.period_id=NEW.period_id
 AND ((e.item_id=NEW.item_id AND e.seq=NEW.seq) OR e.request_id=NEW.request_id)
) BEGIN SELECT RAISE(ABORT,'immutable editorial event'); END;
-- qed:statement
CREATE TRIGGER qed_event_no_update BEFORE UPDATE ON qed_events BEGIN SELECT RAISE(ABORT,'immutable editorial event'); END;
-- qed:statement
CREATE TRIGGER qed_event_no_delete BEFORE DELETE ON qed_events BEGIN SELECT RAISE(ABORT,'immutable editorial event'); END;
-- qed:statement
CREATE TRIGGER qed_publish AFTER INSERT ON qed_events WHEN NEW.action='publish' BEGIN
 INSERT INTO qac_versions SELECT NEW.institution_id,NEW.class_id,NEW.period_id,NEW.item_id,NEW.revision,
 json_extract(NEW.projection,'$.title'),json_extract(NEW.projection,'$.stage'),json_extract(NEW.projection,'$.topic'),
 json_extract(NEW.projection,'$.difficulty'),json_extract(NEW.projection,'$.bncc'),json_extract(NEW.projection,'$.publicDoc');
 INSERT INTO qac_terms SELECT NEW.institution_id,NEW.class_id,NEW.period_id,NEW.item_id,NEW.revision,j.value FROM json_each(NEW.terms) j;
 -- qac_live has an existing BEFORE INSERT anti-replacement trigger; insert only if absent.
 INSERT INTO qac_live SELECT NEW.institution_id,NEW.class_id,NEW.period_id,NEW.item_id,NEW.revision,'active'
 WHERE NOT EXISTS(SELECT 1 FROM qac_live l WHERE l.institution_id=NEW.institution_id AND l.class_id=NEW.class_id AND l.period_id=NEW.period_id AND l.id=NEW.item_id);
 UPDATE qac_live SET state='active',revision=NEW.revision
 WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id AND id=NEW.item_id
 AND (revision<>NEW.revision OR state<>'active');
END;
-- qed:statement
CREATE TRIGGER qed_withdraw AFTER INSERT ON qed_events WHEN NEW.action='withdraw' BEGIN
 UPDATE qac_live SET state='withdrawn' WHERE institution_id=NEW.institution_id AND class_id=NEW.class_id
 AND period_id=NEW.period_id AND id=NEW.item_id AND revision=NEW.affected_revision AND state='active';
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'publication changed') END;
END;
