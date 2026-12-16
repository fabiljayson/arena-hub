-- 007_competition_entities.sql — clé d'unicité exploitable pour rankings/results
-- MySQL considère les NULL comme distincts dans les index uniques :
-- (tournament_id, user_id, team_id) ne déduplique pas les lignes à user_id NULL.
-- On ajoute entity_type/entity_id NOT NULL et on refait les contraintes.

ALTER TABLE rankings
  ADD COLUMN entity_type ENUM('user','team') NOT NULL DEFAULT 'user' AFTER tournament_id,
  ADD COLUMN entity_id   BIGINT UNSIGNED NOT NULL AFTER entity_type,
  DROP INDEX uq_rank_entry,
  ADD UNIQUE KEY uq_rank_entity (tournament_id, entity_type, entity_id),
  ADD KEY idx_rank_entity (entity_type, entity_id);

ALTER TABLE results
  ADD COLUMN entity_type ENUM('user','team') NOT NULL DEFAULT 'user' AFTER tournament_id,
  ADD COLUMN entity_id   BIGINT UNSIGNED NOT NULL AFTER entity_type,
  DROP INDEX uq_result_place,
  ADD UNIQUE KEY uq_result_entity (tournament_id, placement, entity_type, entity_id);
