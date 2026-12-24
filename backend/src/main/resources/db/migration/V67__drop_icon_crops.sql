-- The student-facing thumbnail stays immutable. Only current icons need an editable source.
alter table ctf_drop_icon_images
    add column source_png bytea,
    add column zoom smallint not null default 0,
    add column pos_x smallint not null default 50,
    add column pos_y smallint not null default 50;
