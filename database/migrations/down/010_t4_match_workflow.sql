-- down/010_t4_match_workflow.sql — rollback T4.

DROP TABLE IF EXISTS match_disputes;

UPDATE matches SET status='completed' WHERE status='disputed';
UPDATE matches SET status='completed' WHERE status='walkover';

ALTER TABLE matches
  DROP FOREIGN KEY fk_match_validated_by,
  DROP COLUMN validated_at,
  DROP COLUMN validated_by,
  MODIFY COLUMN status ENUM('scheduled','live','completed','walkover','void')
    NOT NULL DEFAULT 'scheduled';
