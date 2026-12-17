-- down/009_t3_brackets.sql — rollback T3.

ALTER TABLE matches
  DROP FOREIGN KEY fk_match_src_a,
  DROP FOREIGN KEY fk_match_src_b,
  DROP FOREIGN KEY fk_match_bracket,
  DROP KEY idx_match_bracket,
  DROP COLUMN bracket_id,
  DROP COLUMN source_a_match_id,
  DROP COLUMN source_b_match_id;

DROP TABLE IF EXISTS tournament_brackets;
