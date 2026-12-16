-- 004_teams.sql — équipes, membres, invitations

CREATE TABLE IF NOT EXISTS teams (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80) NOT NULL,
  tag         VARCHAR(16) NOT NULL,
  captain_id  BIGINT UNSIGNED NOT NULL,
  game_id     BIGINT UNSIGNED NULL,                  -- jeu principal de l'équipe
  logo_url    VARCHAR(500) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at  TIMESTAMP NULL,
  UNIQUE KEY uq_team_name (name),
  UNIQUE KEY uq_team_tag  (tag),
  KEY idx_team_captain (captain_id),
  CONSTRAINT fk_team_captain FOREIGN KEY (captain_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_team_game    FOREIGN KEY (game_id)    REFERENCES games(id)    ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS team_members (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id    BIGINT UNSIGNED NOT NULL,
  user_id    BIGINT UNSIGNED NOT NULL,
  role       ENUM('captain','member') NOT NULL DEFAULT 'member',
  status     ENUM('active','left','removed') NOT NULL DEFAULT 'active',
  joined_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_team_user_active (team_id, user_id, status),  -- pas de doublon actif
  KEY idx_tm_user (user_id),
  CONSTRAINT fk_tm_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT fk_tm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS team_invitations (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id      BIGINT UNSIGNED NOT NULL,
  inviter_id   BIGINT UNSIGNED NOT NULL,
  invitee_id   BIGINT UNSIGNED NULL,                 -- NULL si invitation par email
  invitee_email VARCHAR(190) NULL,
  token_hash   CHAR(64) NOT NULL,
  status       ENUM('pending','accepted','declined','expired','cancelled') NOT NULL DEFAULT 'pending',
  expires_at   TIMESTAMP NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at  TIMESTAMP NULL,
  UNIQUE KEY uq_invite_token (token_hash),
  KEY idx_invite_team (team_id),
  CONSTRAINT fk_inv_team    FOREIGN KEY (team_id)    REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT fk_inv_inviter FOREIGN KEY (inviter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_inv_invitee FOREIGN KEY (invitee_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
