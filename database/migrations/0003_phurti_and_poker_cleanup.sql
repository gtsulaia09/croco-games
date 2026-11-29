-- Phurti (ფურთი) joins the catalog. Short Deck and Omaha Hi-Lo are no longer offered (owner's
-- decision, 2026-11-29: poker is Texas Hold'em and Omaha only). Their rows stay so that old match
-- history and ratings keep their foreign keys; they are disabled and the API no longer accepts them.
INSERT OR IGNORE INTO game_types (id, family) VALUES ('phurti', 'phurti');
UPDATE game_types SET enabled = 0 WHERE id IN ('shortdeck', 'omaha_hilo');
