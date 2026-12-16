-- 003_tournaments.sql — tournois, règles, lots, calendrier, modération

CREATE TABLE IF NOT EXISTS tournaments (
  id                    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug                  VARCHAR(160) NOT NULL UNIQUE,
  organizer_id          BIGINT UNSIGNED NOT NULL,
  game_id               BIGINT UNSIGNED NOT NULL,
  platform_id           BIGINT UNSIGNED NOT NULL,
  title                 VARCHAR(160) NOT NULL,
  subtitle              VARCHAR(300) NULL,
  description           TEXT NULL,
  format                ENUM('single_elimination','double_elimination','round_robin','group_stage','custom')
                          NOT NULL DEFAULT 'single_elimination',
  team_size             INT UNSIGNED NOT NULL DEFAULT 1,   -- 1 = solo, >1 = équipe
  max_participants      INT UNSIGNED NOT NULL,
  min_participants      INT UNSIGNED NOT NULL DEFAULT 2,
  entry_fee_cents       INT UNSIGNED NOT NULL DEFAULT 0,   -- 0 = gratuit ; >0 = payant
  currency              CHAR(3) NOT NULL DEFAULT 'XOF',
  payments_required     TINYINT(1) NOT NULL DEFAULT 0,     -- 1 = paiement en ligne requis (phase paiements)
  status                ENUM('draft','published','registration_open','registration_closed',
                            'check_in','in_progress','completed','archived')
                          NOT NULL DEFAULT 'draft',
  registration_opens_at TIMESTAMP NULL,
  registration_closes_at TIMESTAMP NULL,
  starts_at             TIMESTAMP NULL,
  ends_at               TIMESTAMP NULL,
  timezone              VARCHAR(64) NOT NULL DEFAULT 'Africa/Lagos',
  venue                 VARCHAR(200) NULL,
  stream_url            VARCHAR(500) NULL,
  banner_url            VARCHAR(500) NULL,
  eligibility           VARCHAR(500) NULL,
  anticheat_policy      VARCHAR(500) NULL,
  is_featured           TINYINT(1) NOT NULL DEFAULT 0,
  moderation_status     ENUM('none','pending','approved','rejected') NOT NULL DEFAULT 'none',
  moderation_note       VARCHAR(500) NULL,
  published_at          TIMESTAMP NULL,
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at            TIMESTAMP NULL,
  KEY idx_t_status (status, moderation_status),
  KEY idx_t_organizer (organizer_id),
  KEY idx_t_game (game_id),
  CONSTRAINT fk_t_org    FOREIGN KEY (organizer_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_t_game   FOREIGN KEY (game_id)      REFERENCES games(id)     ON DELETE RESTRICT,
  CONSTRAINT fk_t_plat   FOREIGN KEY (platform_id)  REFERENCES platforms(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tournament_rules (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  position      SMALLINT UNSIGNED NOT NULL,
  content       TEXT NOT NULL,
  UNIQUE KEY uq_rule_pos (tournament_id, position),
  CONSTRAINT fk_rule_t FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tournament_prizes (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  position      SMALLINT UNSIGNED NOT NULL,          -- 1 = 1er, 2 = 2e, 3 = 3e
  label         VARCHAR(200) NOT NULL,               -- ex: "300 000 FCFA + PS5"
  amount_cents  INT UNSIGNED NULL,                   -- partie monétaire (NULL si non monétaire)
  currency      CHAR(3) NULL,
  UNIQUE KEY uq_prize_pos (tournament_id, position),
  CONSTRAINT fk_prize_t FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tournament_schedules (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  position      SMALLINT UNSIGNED NOT NULL,
  label         VARCHAR(200) NOT NULL,
  detail        VARCHAR(300) NULL,                   -- ex: "Jour J • 14h00"
  starts_at     TIMESTAMP NULL,
  UNIQUE KEY uq_sched_pos (tournament_id, position),
  CONSTRAINT fk_sched_t FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
) ENGINE=InnoDB;
