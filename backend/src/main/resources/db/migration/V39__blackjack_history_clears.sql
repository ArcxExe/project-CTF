-- Clearing a personal view must not remove the rounds behind academic score changes.
CREATE TABLE blackjack_history_clears (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    admin_view BOOLEAN NOT NULL,
    cleared_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, admin_view)
);
