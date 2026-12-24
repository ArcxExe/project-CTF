alter table ctf_drop_config add column policy jsonb not null
    default '{"mode":"ALL","groups":[],"studentRules":{}}';
alter table ctf_drop_openings add column icon jsonb;

-- Historical results keep their original icon when a case is edited or removed.
create table ctf_drop_icon_images (
    id uuid primary key,
    case_id uuid not null,
    data bytea not null
);
create index ctf_drop_icon_history on ctf_drop_openings ((icon->>'imageId')) where icon is not null;
