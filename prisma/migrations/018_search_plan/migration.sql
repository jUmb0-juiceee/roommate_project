alter table saved add column responsible text references account,add column deadline date,add column reminded boolean not null default false,add column track_version int not null default 1;
create table stage_event(id serial primary key,sid text not null references saved on delete cascade,epoch int,actor text not null references account,stage text not null,created timestamptz not null default now());
create index stage_events on stage_event(sid,id desc);
create table watch(id text primary key default gen_random_uuid()::text,gid text not null references team,epoch int not null,title text not null,district text not null,maximum int not null,kind text not null,paused boolean not null default false,version int not null default 1);
create index active_watches on watch(gid,epoch);
create table watch_hit(wid text references watch on delete cascade,lid text references listing,revision int not null,rent int not null,created timestamptz not null default now(),primary key(wid,lid,revision));
create function reset_search_plan() returns trigger language plpgsql as $$
begin
 update watch set paused=true,version=version+1 where gid=new.id;
 update saved set deadline=null,responsible=null,track_version=track_version+1 where gid=new.id;
 return new;
end $$;
create trigger reset_plan after update of epoch on team for each row when(old.epoch<>new.epoch) execute function reset_search_plan();
