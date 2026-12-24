create table ctf_drop_artwork (
    case_id uuid primary key,
    image_id uuid not null unique,
    data bytea not null
);
