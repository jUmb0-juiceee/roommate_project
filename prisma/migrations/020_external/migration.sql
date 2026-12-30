alter table saved add column ext jsonb not null default '{}',add column ext_version int not null default 1;
create table comparison(id text primary key default gen_random_uuid()::text,uid text not null references account,period text references tenure,title text not null,items text[] not null,created timestamptz not null default now());
create index comparisons on comparison(uid,period,created desc);
create index external_url on saved(url) where url is not null;
