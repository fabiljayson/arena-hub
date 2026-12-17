-- 010_t4_match_workflow.sql — T4 : litiges, validation des résultats,
-- walkovers et avancement automatique dans le bracket.

ALTER TABLE matches
  MODIFY COLUMN status ENUM('scheduled','live','completed','walkover','void','disputed')
    NOT NULL DEFAULT 'scheduled',
  ADD COLUMN validated_at TIMESTAMP NULL,
  ADD COLUMN validated_by BIGINT UNSIGNED NULL,
  ADD CONSTRAINT fk_match_validated_by FOREIGN KEY (validated_by) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS match_disputes (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id     BIGINT UNSIGNED NOT NULL,
  tournament_id BIGINT UNSIGNED NOT NULL,
  opened_by    BIGINT UNSIGNED NOT NULL,               -- joueur ou capitaine d'équipe
  reason       VARCHAR(500) NOT NULL,
  status       ENUM('open','upheld','overturned') NOT NULL DEFAULT 'open',
  resolved_by  BIGINT UNSIGNED NULL,
  resolved_at  TIMESTAMP NULL,
  resolution_note VARCHAR(500) NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_md_match (match_id, status),
  KEY idx_md_t (tournament_id, status),
  CONSTRAINT fk_md_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_md_t     FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
  CONSTRAINT fk_md_by    FOREIGN KEY (opened_by) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_md_res   FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;
