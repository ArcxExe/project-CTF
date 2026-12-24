CREATE TABLE dodep_access (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    enabled BOOLEAN NOT NULL
);

INSERT INTO dodep_access (id, enabled) VALUES (1, TRUE);
