-- 005_competition.sql — inscriptions, Player Pass, matchs, résultats, classements, check-ins

CREATE TABLE IF NOT EXISTS registrations (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  user_id       BIGINT UNSIGNED NOT NULL,
  team_id       BIGINT UNSIGNED NULL,                 -- NULL = inscription individuelle
  kind          ENUM('individual','team') NOT NULL,
  player_tag    VARCHAR(64) NULL,                     -- pseudo en jeu (solo)
  contact       VARCHAR(190) NULL,                    -- @pseudo / email de contact
  status        ENUM('registered','checked_in','waitlisted','cancelled','rejected')
                  NOT NULL DEFAULT 'registered',
  registered_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at  TIMESTAMP NULL,
  cancelled_by  BIGINT UNSIGNED NULL,                 -- user_id (self) ou admin/organizer
  notes         VARCHAR(500) NULL,
  -- Un seul inscrit par utilisateur par tournoi ; une équipe = une inscription
  UNIQUE KEY uq_reg_user  (tournament_id, user_id),
  UNIQUE KEY uq_reg_team  (tournament_id, team_id),
  KEY idx_reg_tournament_status (tournament_id, status),
  KEY idx_reg_user (user_id),
  CONSTRAINT fk_reg_t   FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_reg_u   FOREIGN KEY (user_id)       REFERENCES users(id)       ON DELETE RESTRICT,
  CONSTRAINT fk_reg_team FOREIGN KEY (team_id)      REFERENCES teams(id)       ON DELETE RESTRICT,
  CONSTRAINT fk_reg_cancel FOREIGN KEY (cancelled_by) REFERENCES users(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS player_passes (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code           VARCHAR(20) NOT NULL UNIQUE,        -- ex: AH-7K2M9X (généré serveur)
  registration_id BIGINT UNSIGNED NOT NULL,
  user_id        BIGINT UNSIGNED NOT NULL,
  tournament_id  BIGINT UNSIGNED NOT NULL,
  issued_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at     TIMESTAMP NULL,
  UNIQUE KEY uq_pass_reg (registration_id),          -- un Pass par inscription
  KEY idx_pass_user (user_id),
  KEY idx_pass_code (code),
  CONSTRAINT fk_pass_reg  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  CONSTRAINT fk_pass_user FOREIGN KEY (user_id)        REFERENCES users(id)         ON DELETE CASCADE,
  CONSTRAINT fk_pass_t    FOREIGN KEY (tournament_id)  REFERENCES tournaments(id)   ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS matches (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id  BIGINT UNSIGNED NOT NULL,
  round_number   SMALLINT UNSIGNED NOT NULL,
  position       SMALLINT UNSIGNED NOT NULL,          -- position dans le bracket
  label          VARCHAR(120) NULL,                   -- ex: "Quarts de finale"
  status         ENUM('scheduled','live','completed','walkover','void')
                   NOT NULL DEFAULT 'scheduled',
  scheduled_at   TIMESTAMP NULL,
  best_of        TINYINT UNSIGNED NULL,               -- BO1/BO3/BO5
  stream_url     VARCHAR(500) NULL,
  created_by     BIGINT UNSIGNED NULL,
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_match_pos (tournament_id, round_number, position),
  KEY idx_match_t (tournament_id, status),
  CONSTRAINT fk_match_t FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_match_by FOREIGN KEY (created_by)   REFERENCES users(id)       ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS match_participants (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id        BIGINT UNSIGNED NOT NULL,
  side            TINYINT UNSIGNED NOT NULL,          -- 1 ou 2
  participant_type ENUM('user','team') NOT NULL,
  user_id         BIGINT UNSIGNED NULL,
  team_id         BIGINT UNSIGNED NULL,
  seed            SMALLINT UNSIGNED NULL,
  score           INT NULL,                           -- score de la série (ex: 2-1)
  result          ENUM('win','loss','draw') NULL,
  UNIQUE KEY uq_mp_side (match_id, side),
  CONSTRAINT fk_mp_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_mp_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  CONSTRAINT fk_mp_team  FOREIGN KEY (team_id)  REFERENCES teams(id)  ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS results (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  user_id       BIGINT UNSIGNED NULL,                 -- NULL si classement d'équipe
  team_id       BIGINT UNSIGNED NULL,
  placement     SMALLINT UNSIGNED NOT NULL,           -- 1 = champion
  points        INT NOT NULL DEFAULT 0,
  prize_label   VARCHAR(200) NULL,
  published_at  TIMESTAMP NULL,
  UNIQUE KEY uq_result_place (tournament_id, placement, user_id, team_id),
  CONSTRAINT fk_res_t    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_res_u    FOREIGN KEY (user_id)       REFERENCES users(id)       ON DELETE SET NULL,
  CONSTRAINT fk_res_team FOREIGN KEY (team_id)       REFERENCES teams(id)       ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rankings (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id BIGINT UNSIGNED NOT NULL,
  user_id       BIGINT UNSIGNED NULL,
  team_id       BIGINT UNSIGNED NULL,
  points        INT NOT NULL DEFAULT 0,
  wins          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  losses        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_rank_entry (tournament_id, user_id, team_id),
  CONSTRAINT fk_rank_t    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_rank_u    FOREIGN KEY (user_id)       REFERENCES users(id)       ON DELETE CASCADE,
  CONSTRAINT fk_rank_team FOREIGN KEY (team_id)       REFERENCES teams(id)       ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS check_ins (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  registration_id BIGINT UNSIGNED NOT NULL,
  checked_in_by   BIGINT UNSIGNED NULL,               -- organisateur/admin
  method          ENUM('manual','qr','code') NOT NULL DEFAULT 'manual',
  checked_in_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note            VARCHAR(300) NULL,
  KEY idx_checkin_reg (registration_id),
  CONSTRAINT fk_ci_reg FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  CONSTRAINT fk_ci_by  FOREIGN KEY (checked_in_by)   REFERENCES users(id)          ON DELETE SET NULL
) ENGINE=InnoDB;
