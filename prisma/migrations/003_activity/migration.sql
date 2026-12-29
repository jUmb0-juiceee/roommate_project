create table activity (
 id serial primary key,
 uid text references account on delete set null,
 action text not null, created timestamptz not null default now()
);
create index activity_user on activity(uid,id);
create index activity_time on activity(created,action);
alter table asset add column purpose text not null default 'photo' check(purpose in ('photo','chat'));
alter table message add column attachment text unique references asset;
create table allocation (
 sid text primary key references saved on delete cascade,
 version int not null default 1,
 revision int not null, shares jsonb not null, approvals text[] not null default '{}'
);
create index if not exists pending_moderation on listing(state,updated);
create index if not exists chat_list on reader(uid,cid);
create index if not exists incoming_likes on interest(dst,kind);
create index if not exists saved_by_group on saved(gid,id);
create index if not exists saved_by_user on saved(uid,id);
create index if not exists vote_by_user on vote(uid);
create index if not exists reports_by_user on report(uid);
create index if not exists expires_at on session(expires);
