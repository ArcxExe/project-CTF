ALTER TABLE ctf_drop_openings ADD COLUMN charges jsonb NOT NULL DEFAULT '[]';
ALTER TABLE ctf_drop_config ADD COLUMN feed_after_id bigint NOT NULL DEFAULT 0;
