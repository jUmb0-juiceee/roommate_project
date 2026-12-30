create table work_item(
 id text primary key default gen_random_uuid()::text,gid text not null references team,epoch int not null,author text not null references account,
 kind text not null references module,title text not null,body text not null,owner text references account,due date,priority text not null,
 amount bigint not null check(amount>=0),options text[] not null default '{}',participants text[] not null default '{}',secret boolean not null default false,
 state text not null default 'Открыто',version int not null default 1,created timestamptz not null default now(),reminded boolean not null default false,
 nonce text not null,unique(author,nonce));
create index work_by_team on work_item(gid,epoch,kind,created desc);
create table ballot(item text references work_item,uid text references account,choice text not null,primary key(item,uid));
create table work_log(id serial primary key,item text not null references work_item,actor text not null references account,body text not null,created timestamptz not null default now());
create index work_history on work_log(item,id desc);
