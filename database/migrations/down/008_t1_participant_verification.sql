-- down/008_t1_participant_verification.sql — rollback de la migration 008.
-- Best-effort : les statuts ajoutés sont ramenés à des équivalents legacy.

DROP TABLE IF EXISTS notification_jobs;

UPDATE registrations SET status = 'rejected' WHERE status = 'disqualified';
UPDATE registrations SET status = 'registered' WHERE status IN ('pending', 'confirmed');

ALTER TABLE registrations
  DROP KEY idx_reg_t_status,
  DROP COLUMN rejection_reason,
  DROP COLUMN status_changed_at,
  DROP COLUMN status_changed_by,
  MODIFY COLUMN status ENUM('registered','checked_in','waitlisted','cancelled','rejected')
    NOT NULL DEFAULT 'registered';

UPDATE tournaments SET status = 'archived' WHERE status IN (
  'awaiting_review','participants_verified','ready_for_bracket','bracket_generated','cancelled');

ALTER TABLE tournaments
  DROP COLUMN cancelled_reason,
  DROP COLUMN cancelled_at,
  DROP COLUMN cancelled_by,
  DROP COLUMN registration_approval_required,
  DROP COLUMN check_in_required,
  DROP COLUMN check_in_opens_at,
  DROP COLUMN check_in_closes_at,
  DROP COLUMN capacity_reached_at,
  MODIFY COLUMN status ENUM('draft','published','registration_open','registration_closed',
    'check_in','in_progress','completed','archived') NOT NULL DEFAULT 'draft';
