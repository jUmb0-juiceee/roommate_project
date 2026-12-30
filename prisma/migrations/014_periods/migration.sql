create table tenure (
 id text primary key default gen_random_uuid()::text,gid text not null references team,epoch int not null,
 people text[] not null,started timestamptz not null default now(),ended timestamptz,unique(gid,epoch));
create index past_members on tenure using gin(people);
insert into tenure(gid,epoch,people,started)
 select t.id,t.epoch,array_agg(uid order by joined,uid),coalesce(max(joined),now()) from team t join member on gid=t.id group by t.id;
-- Initial founder and batch demo installations. Later epochs are snapshotted after roster changes.
create function first_tenure() returns trigger language plpgsql as $$
begin
 insert into tenure(gid,epoch,people) select new.gid,1,array[new.uid] from team where id=new.gid and epoch=1
 on conflict(gid,epoch) do update set people=array_append(tenure.people,new.uid);
 return new;
end $$;
create trigger founder after insert on member for each row execute function first_tenure();
create function new_tenure() returns trigger language plpgsql as $$
begin
 update tenure set ended=now() where gid=new.id and epoch=old.epoch;
 insert into tenure(gid,epoch,people) select gid,new.epoch,array_agg(uid order by joined,uid) from member where gid=new.id group by gid;
 return new;
end $$;
create trigger rollover after update of epoch on team for each row when(old.epoch<>new.epoch) execute function new_tenure();
alter table work_item add column category text not null default 'Прочее', add column method text not null default 'Поровну',add column shares int[],add column origin text references work_item;
create unique index carry_once on work_item(gid,epoch,origin);
create table repayment(
 id text primary key default gen_random_uuid()::text,period text not null references tenure,
 sender text not null references account,recipient text not null references account,amount int not null check(amount>0),
 state text not null default 'Ожидает' check(state in ('Ожидает','Получено','Отклонено','Отменено')),
 created timestamptz not null default now(),resolved timestamptz,nonce text not null,unique(sender,nonce),check(sender<>recipient));
create index repayments on repayment(period,created desc);
