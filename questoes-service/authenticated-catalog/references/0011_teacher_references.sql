-- Atomically apply in isolated reference-organization pilot only.
-- qrf:statement
CREATE TABLE qrf_events(
 teacher TEXT NOT NULL REFERENCES qac_principals(id), institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 4096),
 request_id TEXT NOT NULL, fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64), operation TEXT NOT NULL CHECK(operation IN ('create','rename','add','remove')),
 collection_id TEXT NOT NULL, title TEXT, title_key TEXT, question_id TEXT, revision INTEGER, at INTEGER NOT NULL CHECK(at BETWEEN 1 AND 8640000000000000),
 CHECK((operation IN ('create','rename') AND collection_id<>'favorites' AND length(title) BETWEEN 1 AND 120 AND title_key IS NOT NULL AND question_id IS NULL AND revision IS NULL)
 OR (operation IN ('add','remove') AND title IS NULL AND title_key IS NULL AND question_id IS NOT NULL AND revision BETWEEN 1 AND 2147483647)),
 PRIMARY KEY(teacher,institution_id,class_id,period_id,seq),UNIQUE(teacher,institution_id,class_id,period_id,request_id),FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qrf:statement
CREATE TABLE qrf_collections(
 teacher TEXT NOT NULL REFERENCES qac_principals(id), institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, id TEXT NOT NULL CHECK(id<>'favorites'), title TEXT NOT NULL, title_key TEXT NOT NULL,
 PRIMARY KEY(teacher,institution_id,class_id,period_id,id),UNIQUE(teacher,institution_id,class_id,period_id,title_key),FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id)
) STRICT;
-- qrf:statement
CREATE TABLE qrf_entries(
 teacher TEXT NOT NULL REFERENCES qac_principals(id), institution_id TEXT NOT NULL, class_id TEXT NOT NULL, period_id TEXT NOT NULL, collection_id TEXT NOT NULL, question_id TEXT NOT NULL, revision INTEGER NOT NULL, added_seq INTEGER NOT NULL, added_at INTEGER NOT NULL,
 PRIMARY KEY(teacher,institution_id,class_id,period_id,collection_id,question_id,revision),FOREIGN KEY(institution_id,class_id,period_id) REFERENCES qac_scopes(institution_id,class_id,period_id),
 FOREIGN KEY(teacher,institution_id,class_id,period_id,added_seq) REFERENCES qrf_events(teacher,institution_id,class_id,period_id,seq)
) STRICT;
-- qrf:statement
CREATE INDEX qrf_page ON qrf_entries(teacher,institution_id,class_id,period_id,collection_id,added_seq DESC);
-- qrf:statement
CREATE TRIGGER qrf_no_update BEFORE UPDATE ON qrf_events BEGIN SELECT RAISE(ABORT,'immutable reference receipt'); END;
-- qrf:statement
CREATE TRIGGER qrf_no_delete BEFORE DELETE ON qrf_events BEGIN SELECT RAISE(ABORT,'immutable reference receipt'); END;
-- qrf:statement
CREATE TRIGGER qrf_no_replace BEFORE INSERT ON qrf_events WHEN EXISTS(
 SELECT 1 FROM qrf_events WHERE teacher=NEW.teacher AND institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id AND (seq=NEW.seq OR request_id=NEW.request_id)
) BEGIN SELECT RAISE(ABORT,'immutable reference receipt'); END;
-- qrf:statement
CREATE TRIGGER qrf_apply AFTER INSERT ON qrf_events BEGIN
 INSERT INTO qrf_collections SELECT NEW.teacher,NEW.institution_id,NEW.class_id,NEW.period_id,NEW.collection_id,NEW.title,NEW.title_key WHERE NEW.operation='create';
 INSERT INTO qrf_entries SELECT NEW.teacher,NEW.institution_id,NEW.class_id,NEW.period_id,NEW.collection_id,NEW.question_id,NEW.revision,NEW.seq,NEW.at WHERE NEW.operation='add';
 UPDATE qrf_collections SET title=NEW.title,title_key=NEW.title_key WHERE NEW.operation='rename' AND teacher=NEW.teacher AND institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id AND id=NEW.collection_id;
 DELETE FROM qrf_entries WHERE NEW.operation='remove' AND teacher=NEW.teacher AND institution_id=NEW.institution_id AND class_id=NEW.class_id AND period_id=NEW.period_id AND collection_id=NEW.collection_id AND question_id=NEW.question_id AND revision=NEW.revision;
END;
