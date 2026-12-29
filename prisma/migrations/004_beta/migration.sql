alter table request add column negative text[] not null default '{}';
create index request_slots on request(slot) where not done;
create table request_action(rid text references request, version int, uid text not null references account, payload jsonb not null, primary key(rid,version));
create table visit_check(rid text references request,uid text references account, item int check(item between 0 and 3), primary key(rid,uid,item));
alter table allocation add column extras jsonb;
create table decision(id serial primary key,gid text references team,sid text,kind text not null,snapshot jsonb not null,created timestamptz not null default now());
create index decisions on decision(gid,sid,id);
create function archive_decision() returns trigger language plpgsql as $$
begin
 if tg_table_name='agreement' then
 insert into decision(gid,kind,snapshot) values(old.gid,tg_table_name,to_jsonb(old));
 else
 insert into decision(gid,sid,kind,snapshot) select gid,id,tg_table_name,to_jsonb(old) from saved where id=old.sid;
 end if;
 return old;
end $$;
create trigger allocation_history before update or delete on allocation for each row execute function archive_decision();
create trigger agreement_history before update or delete on agreement for each row execute function archive_decision();
create trigger vote_history before update or delete on vote for each row execute function archive_decision();
alter table saved add column created timestamptz not null default now();
create table discussion(id serial primary key,sid text not null references saved on delete cascade,uid text not null references account,body text not null check(length(body) between 1 and 1500),created timestamptz not null default now());
create index discussion_item on discussion(sid,id);
alter table message add column edited timestamptz,add column removed boolean not null default false,add column reply int references message, add column nonce text;
create unique index message_nonce on message(cid,uid,nonce);
alter table reader add column archived boolean not null default false,add column muted boolean not null default false;
alter table asset add column created timestamptz not null default now();
alter table search add column enabled boolean not null default true;
alter table team add column limits jsonb,add column agreed text[] not null default '{}',add column recruiting text[] not null default '{}';
create table renewal(lid text references listing,expires timestamptz,primary key(lid,expires));
