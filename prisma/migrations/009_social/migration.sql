alter table account add column resume_on date;
create table candidate(uid text references account, target text references account,note text not null default '',created timestamptz not null default now(),primary key(uid,target),check(uid<>target));
create table introduction(cid text references chat,uid text references account,answers jsonb not null, primary key(cid,uid));
create table meeting(cid text primary key references chat, proposer text not null references account,slot timestamptz not null,kind text not null,state text not null,version int not null default 1,reminded boolean not null default false);
create table module(name text primary key, enabled boolean not null default true);
insert into module(name) values ('Знакомство'),('Задачи'),('Голосования'),('Переезд'),('Покупки'),('Обязанности'),('Расходы'),('Правила');
