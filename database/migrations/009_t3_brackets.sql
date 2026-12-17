-- 009_t3_brackets.sql — T3 : versioning des brackets, matérialisation
-- des matchs générés et liens d'alimentation (winner_from).

-- Versions de bracket par tournoi (draft → confirmed → superseded)
CREATE TABLE IF NOT EXISTS tournament_brackets (
  id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tournament_id    BIGINT UNSIGNED NOT NULL,
  version          SMALLINT UNSIGNED NOT NULL,
  status           ENUM('draft','confirmed','superseded') NOT NULL DEFAULT 'draft',
  seeding_method   VARCHAR(20) NOT NULL DEFAULT 'standard',
  participant_count SMALLINT UNSIGNED NOT NULL,
  bracket_size     SMALLINT UNSIGNED NOT NULL,
  rounds           TINYINT UNSIGNED NOT NULL,
  payload          JSON NOT NULL,                        -- structure Bracket sérialisée
  created_by       BIGINT UNSIGNED NULL,
  confirmed_at     TIMESTAMP NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tb_version (tournament_id, version),
  KEY idx_tb_t (tournament_id, status),
  CONSTRAINT fk_tb_t    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_tb_by   FOREIGN KEY (created_by)    REFERENCES users(id)       ON DELETE SET NULL
) ENGINE=InnoDB;

-- Matches générés : rattachement au bracket + sources (tour précédent)
ALTER TABLE matches
  ADD COLUMN bracket_id        BIGINT UNSIGNED NULL AFTER tournament_id,
  ADD COLUMN source_a_match_id BIGINT UNSIGNED NULL,
  ADD COLUMN source_b_match_id BIGINT UNSIGNED NULL,
  ADD KEY idx_match_bracket (bracket_id),
  ADD CONSTRAINT fk_match_bracket FOREIGN KEY (bracket_id) REFERENCES tournament_brackets(id) ON DELETE CASCADE,
  ADD CONSTRAINT fk_match_src_a FOREIGN KEY (source_a_match_id) REFERENCES matches(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_match_src_b FOREIGN KEY (source_b_match_id) REFERENCES matches(id) ON DELETE SET NULL;
