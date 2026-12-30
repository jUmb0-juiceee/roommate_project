create table join_link(id text primary key default gen_random_uuid()::text,gid text not null unique references team,epoch int not null,issuer text not null references account,digest text not null unique,expires timestamptz not null,claimed boolean not null default false);
alter table invite add column via text not null default 'chat',add column link_id text references join_link on delete cascade,add column approved text[] not null default '{}';
create function invalidate_links() returns trigger language plpgsql as $$
begin
 if new.leader is distinct from old.leader or new.epoch<>old.epoch or not (old.recruiting <@ new.recruiting) then delete from join_link where gid=new.id;end if;
 return new;
end $$;
create trigger invalidate_links after update on team for each row execute function invalidate_links();
create table vacancy(id text primary key default gen_random_uuid()::text,period text not null unique references tenure,leaver text not null references account,kind text not null,budget int not null,available date not null,approvals text[] not null,created timestamptz not null default now());
create table applicant(vid text references vacancy on delete cascade,uid text references account,primary key(vid,uid));
