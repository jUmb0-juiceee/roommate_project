alter table reader add column pinned boolean not null default false, add column bookmark int references message on delete set null, add column draft text not null default '';
create table reaction(mid int references message on delete cascade,uid text references account,icon text not null,primary key(mid,uid));
alter table feedback add column category text not null default 'Другое', add column closed boolean not null default false;
create table ticket_reply(id serial primary key,ticket text not null references feedback on delete cascade,staff boolean not null,body text not null,created timestamptz not null default now());
insert into ticket_reply(ticket,staff,body,created) select id,true,response,created from feedback where response is not null;
create index ticket_timeline on ticket_reply(ticket,id);
