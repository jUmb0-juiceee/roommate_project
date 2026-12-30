create table routine(
 id text primary key default gen_random_uuid()::text, period text not null references tenure, author text not null references account,
 kind text not null references module,title text not null,category text not null,people text[] not null,amount int not null check(amount>=0),
 begins date not null,until_date date,frequency text not null,step int not null default 0,next_due date not null,
 paused boolean not null default false,nonce text not null,unique(author,nonce));
create index upcoming on routine(next_due) where not paused;
create table occurrence(
 id text primary key default gen_random_uuid()::text,series text not null references routine,scheduled date not null,due date not null,owner text not null references account,
 state text not null default 'Запланировано',amount int not null,version int not null default 1,reminded boolean not null default false,
 item text unique references work_item,unique(series,scheduled));
create index schedule_due on occurrence(due);
create function revoke_profile_invites() returns trigger language plpgsql as $$
begin
 delete from invite where uid=new.id or gid in(select gid from member where uid=new.id);
 return new;
end $$;
create trigger changed_profile after update of profile on account for each row when(old.profile is distinct from new.profile) execute function revoke_profile_invites();
