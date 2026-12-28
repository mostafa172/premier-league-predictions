-- The app stores a single season. Allocations live on the prediction they score.
ALTER TABLE predictions
  ADD COLUMN special TEXT CHECK (special IN ('triple','twin_double','insurance','sniper',
    'precision','second_chance','bonus_boost','twin_boost')),
  ADD COLUMN backup_home SMALLINT,
  ADD COLUMN backup_away SMALLINT,
  ADD COLUMN second_bonus_pick SMALLINT,
  ADD CONSTRAINT valid_special_payload CHECK (
    CASE WHEN special = 'second_chance' THEN
      backup_home IS NOT NULL AND backup_away IS NOT NULL
      AND backup_home BETWEEN 0 AND 20 AND backup_away BETWEEN 0 AND 20
      AND (backup_home,backup_away) <> (predicted_home_score,predicted_away_score)
    ELSE backup_home IS NULL AND backup_away IS NULL END
    AND CASE WHEN special = 'twin_boost' THEN
      bonus_pick IS NOT NULL AND second_bonus_pick IS NOT NULL
      AND second_bonus_pick BETWEEN 1 AND 3 AND second_bonus_pick <> bonus_pick
    ELSE second_bonus_pick IS NULL END
    AND (special IS DISTINCT FROM 'bonus_boost' OR bonus_pick IS NOT NULL)
    AND (special NOT IN ('triple','twin_double') OR is_double)
  ),
  DROP CONSTRAINT prediction_bonus_award,
  ADD CONSTRAINT prediction_bonus_award CHECK (
    points >= bonus_points AND (bonus_points = 0 OR (bonus_pick IS NOT NULL AND
      CASE special
        WHEN 'bonus_boost' THEN bonus_points = 2 * bonus_pick
        WHEN 'twin_boost' THEN bonus_points IN (bonus_pick,second_bonus_pick,bonus_pick+second_bonus_pick)
        ELSE bonus_points = bonus_pick END))
  );

CREATE UNIQUE INDEX one_use_per_special ON predictions (user_id, special)
  WHERE special IS NOT NULL AND special <> 'twin_double';
CREATE INDEX special_inventory ON predictions (user_id) WHERE special IS NOT NULL;
