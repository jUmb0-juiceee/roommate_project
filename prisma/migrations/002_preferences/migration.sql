create table search (
 id text primary key default gen_random_uuid()::text,
 uid text not null references account, name text not null,
 filters jsonb not null, created timestamptz not null default now(), unique(uid,name)
);
create table search_hit (
 sid text references search on delete cascade, lid text references listing,
 primary key(sid,lid)
);
alter table session add column id text unique not null default gen_random_uuid()::text, add column created timestamptz not null default now();
alter table account add column muted text[] not null default '{}';
create table feedback (
 id text primary key default gen_random_uuid()::text, uid text not null references account,
 body text not null, response text, created timestamptz not null default now()
);
create index feedback_inbox on feedback(uid,created);
create table agreement (
 gid text primary key references team, body text not null,
 version int not null default 1, approvals text[] not null default '{}'
);
