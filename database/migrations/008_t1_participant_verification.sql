-- 008_t1_participant_verification.sql — T1 : cycle de vie étendu,
-- statuts d'inscription (pending/confirmed/disqualified), check-in,
-- capacité automatique et file d'attente de notifications.

-- Tournois : nouveaux statuts + champs d'annulation / check-in / capacité
ALTER TABLE tournaments
  MODIFY COLUMN status ENUM(
    'draft','published','registration_open','awaiting_review',
    'registration_closed','participants_verified','ready_for_bracket',
    'bracket_generated','check_in','in_progress','completed','archived','cancelled'
  ) NOT NULL DEFAULT 'draft',
  ADD COLUMN cancelled_reason   VARCHAR(300) NULL AFTER status,
  ADD COLUMN cancelled_at       TIMESTAMP NULL AFTER cancelled_reason,
  ADD COLUMN cancelled_by       BIGINT UNSIGNED NULL AFTER cancelled_at,
  ADD COLUMN registration_approval_required TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN check_in_required  TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN check_in_opens_at  TIMESTAMP NULL,
  ADD COLUMN check_in_closes_at TIMESTAMP NULL,
  ADD COLUMN capacity_reached_at TIMESTAMP NULL;

-- Inscriptions : pending/confirmed/disqualified, registered → confirmed
ALTER TABLE registrations
  MODIFY COLUMN status ENUM(
    'pending','confirmed','registered','checked_in','waitlisted','cancelled','rejected'
  ) NOT NULL DEFAULT 'registered';
UPDATE registrations SET status = 'confirmed' WHERE status = 'registered';
ALTER TABLE registrations
  MODIFY COLUMN status ENUM(
    'pending','confirmed','checked_in','waitlisted','cancelled','rejected','disqualified'
  ) NOT NULL DEFAULT 'confirmed',
  ADD COLUMN rejection_reason   VARCHAR(500) NULL,
  ADD COLUMN status_changed_at  TIMESTAMP NULL,
  ADD COLUMN status_changed_by  BIGINT UNSIGNED NULL,
  ADD KEY idx_reg_t_status (tournament_id, status, user_id);

-- File d'attente des emails/notifications (outbox, worker in-process)
CREATE TABLE IF NOT EXISTS notification_jobs (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id         BIGINT UNSIGNED NULL,
  kind            VARCHAR(80) NOT NULL,
  payload         JSON NOT NULL,
  attempts        INT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status          ENUM('pending','done','failed') NOT NULL DEFAULT 'pending',
  last_error      VARCHAR(500) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at    TIMESTAMP NULL,
  KEY idx_nj_due (status, next_attempt_at),
  CONSTRAINT fk_nj_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
