-- The team each seat played for in a team game (Bura 5 and Phurti with four players, team Joker),
-- so a team's win counts as a win for both partners, and voiding the match takes back exactly
-- that. NULL for individual games and for matches recorded before this column existed: those
-- keep the result they were counted with (partners sharing first place counted as a draw).
ALTER TABLE match_participants ADD COLUMN team INTEGER;
