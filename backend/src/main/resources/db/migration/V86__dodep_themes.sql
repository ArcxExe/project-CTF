-- No row means locked. Choosing classic never revokes the reward.
CREATE TABLE dodep_themes (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    theme varchar(7) NOT NULL CHECK (theme IN ('classic', 'night')),
    unlocked_at timestamptz NOT NULL DEFAULT now()
);
