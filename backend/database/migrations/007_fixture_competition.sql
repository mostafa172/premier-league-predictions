-- NULL keeps older and manually entered fixtures on the default schedule.
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS competition_code VARCHAR(12);
