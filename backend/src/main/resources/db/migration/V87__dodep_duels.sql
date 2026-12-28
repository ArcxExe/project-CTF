-- At most one active duel and one replayable reply per account.
CREATE TABLE dodep_duels (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    session_data text NOT NULL
);
