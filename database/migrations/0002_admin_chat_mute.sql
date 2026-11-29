-- Platform-wide chat mute set by staff (admin panel). A muted player can still read every chat,
-- play and use the rest of the site; sending chat messages is refused until chat_muted_until.
ALTER TABLE users ADD COLUMN chat_muted_until INTEGER;
ALTER TABLE users ADD COLUMN chat_mute_reason TEXT CHECK (chat_mute_reason IS NULL OR length(chat_mute_reason) <= 300);
