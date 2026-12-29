alter table report add column assigned text references account,add column priority int not null default 1 check(priority between 1 and 3);
alter table search add column people boolean not null default false;
create table candidate_hit(sid text references search on delete cascade, candidate text references account, primary key(sid,candidate));
alter table activity add column demo boolean not null default false;
update activity set demo=true where uid like 'aaaa0000-0000-4000-8000-%';
create function label_demo() returns trigger language plpgsql as $$
begin new.demo=coalesce(new.uid like 'aaaa0000-0000-4000-8000-%',false); return new; end $$;
create trigger activity_demo before insert on activity for each row execute function label_demo();
create index account_cursor on account(city,id) where state='Активна' and status='active';
create index activity_user_time on activity(uid,created);
