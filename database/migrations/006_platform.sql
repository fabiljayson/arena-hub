-- 006_platform.sql — notifications, signalements, audit, paiements (futur)

CREATE TABLE IF NOT EXISTS notifications (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     BIGINT UNSIGNED NOT NULL,
  type        VARCHAR(60) NOT NULL,                   -- registration.confirmed, tournament.started, ...
  title       VARCHAR(200) NOT NULL,
  body        VARCHAR(500) NULL,
  data        JSON NULL,                              -- contexte (tournament_id, registration_id...)
  read_at     TIMESTAMP NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notif_user (user_id, read_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reports (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reporter_id   BIGINT UNSIGNED NULL,                 -- NULL = anonyme
  target_type   ENUM('user','tournament','match','team','registration') NOT NULL,
  target_id     VARCHAR(64) NOT NULL,                 -- id texte pour flexibilité
  reason        VARCHAR(60) NOT NULL,                 -- cheating, toxicity, fraud, other
  details       TEXT NULL,
  status        ENUM('open','reviewing','resolved','dismissed') NOT NULL DEFAULT 'open',
  resolved_by   BIGINT UNSIGNED NULL,
  resolved_at   TIMESTAMP NULL,
  resolution    VARCHAR(500) NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_report_status (status),
  CONSTRAINT fk_report_user FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_report_resolver FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id    BIGINT UNSIGNED NULL,                   -- NULL = système
  action      VARCHAR(80) NOT NULL,                   -- ex: admin.user.suspend, tournament.publish
  entity_type VARCHAR(60) NULL,
  entity_id   VARCHAR(64) NULL,
  metadata    JSON NULL,
  ip          VARCHAR(45) NULL,
  user_agent  VARCHAR(300) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_actor (actor_id),
  KEY idx_audit_entity (entity_type, entity_id),
  KEY idx_audit_created (created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Paiements : conçu pour intégration future (Stripe, Mobile Money, etc.)
CREATE TABLE IF NOT EXISTS payments (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  registration_id BIGINT UNSIGNED NULL,
  user_id         BIGINT UNSIGNED NOT NULL,
  tournament_id   BIGINT UNSIGNED NULL,
  provider        VARCHAR(40) NOT NULL DEFAULT 'manual', -- manual | stripe | mtn_momo | ...
  provider_ref    VARCHAR(120) NULL,
  amount_cents    INT UNSIGNED NOT NULL,
  currency        CHAR(3) NOT NULL DEFAULT 'XOF',
  status          ENUM('pending','requires_action','succeeded','failed','refunded','cancelled')
                    NOT NULL DEFAULT 'pending',
  idempotency_key VARCHAR(80) NULL,
  failure_reason  VARCHAR(300) NULL,
  paid_at         TIMESTAMP NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payment_idem (idempotency_key),
  KEY idx_payment_user (user_id),
  KEY idx_payment_status (status),
  CONSTRAINT fk_pay_reg  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE SET NULL,
  CONSTRAINT fk_pay_user FOREIGN KEY (user_id)        REFERENCES users(id)         ON DELETE RESTRICT,
  CONSTRAINT fk_pay_t    FOREIGN KEY (tournament_id)  REFERENCES tournaments(id)   ON DELETE SET NULL
) ENGINE=InnoDB;
