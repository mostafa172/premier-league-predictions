-- Immutable first-pick history, even when the player clears the pick.
-- A separate table avoids upgrading shared fixture locks during player saves.
CREATE TABLE bonus_menu_protection (fixture_id integer PRIMARY KEY);

CREATE FUNCTION protect_bonus_menu() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO bonus_menu_protection(fixture_id) VALUES (NEW.fixture_id)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;

CREATE TRIGGER protect_saved_bonus
AFTER INSERT OR UPDATE OF fixture_id, bonus_pick, second_bonus_pick ON predictions
FOR EACH ROW WHEN (NEW.bonus_pick IS NOT NULL OR NEW.second_bonus_pick IS NOT NULL)
EXECUTE FUNCTION protect_bonus_menu();

INSERT INTO bonus_menu_protection(fixture_id)
SELECT DISTINCT fixture_id FROM predictions WHERE bonus_pick IS NOT NULL OR second_bonus_pick IS NOT NULL
ON CONFLICT DO NOTHING;
