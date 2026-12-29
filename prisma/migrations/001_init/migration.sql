create table city(id text primary key, districts text[] not null);
insert into city values ('Санкт-Петербург',array['Адмиралтейский','Василеостровский','Выборгский','Калининский','Кировский','Колпинский','Красногвардейский','Красносельский','Кронштадтский','Курортный','Московский','Невский','Петроградский','Петродворцовый','Приморский','Пушкинский','Фрунзенский','Центральный']);
create table account(
 id text primary key default gen_random_uuid()::text, email text unique not null, hash text not null,
 name text not null, role text not null default 'user' check(role in ('user','admin','moderator')),
 status text not null default 'active', created timestamptz not null default now(), terms int not null default 1,
 seen timestamptz not null default now(), state text not null default 'Черновик', city text references city,
 budget int check(budget>0), startdate date, enddate date, districts text[] default '{}', profile jsonb not null default '{}', avatar text);
create index discovery on account(city,state,budget,startdate,enddate);
create table session(token text primary key, uid text not null references account, expires timestamptz not null);
create index sessions on session(uid);
create table asset(id text primary key, uid text not null references account);
alter table account add foreign key(avatar) references asset;
create table interest(src text references account,dst text references account,kind text not null,until timestamptz,primary key(src,dst),check(src<>dst));
create table blocked(src text references account,dst text references account,primary key(src,dst),check(src<>dst));
create view barriers as select * from blocked union all select dst,src from blocked;
create table chat(id text primary key default gen_random_uuid()::text, kind text not null, a text references account,b text references account, closed boolean default false, created timestamptz default now(),check(a<b));
create unique index live_pair on chat(a,b) where not closed;
create table reader(cid text references chat,uid text references account,pos int default 0,primary key(cid,uid));
create table message(id serial primary key,cid text not null references chat,uid text not null references account,body text not null,created timestamptz default now());
create index history on message(cid,id);
create table notice(id serial primary key,uid text not null references account,body text not null,path text not null,seen boolean default false,created timestamptz default now());
create index inbox on notice(uid,seen,id);
create table team(id text primary key references chat,leader text references account,revision int not null default 1);
create table member(uid text primary key references account,gid text not null references team,joined timestamptz default now());
create index members on member(gid);
create table invite(gid text references team,uid text references account,expires timestamptz not null,primary key(gid,uid));
create table listing(id text primary key default gen_random_uuid()::text,owner text not null references account,city text not null references city,district text not null,title text not null,kind text not null,rent int not null check(rent>0),capacity int not null check(capacity>0),available date not null,details jsonb not null,photos text[] default '{}',state text default 'Черновик',revision int not null default 1,reason text,updated timestamptz default now(),expires timestamptz);
create index catalog on listing(city,state,district,kind,rent,expires);
create index authored on listing(owner);
create table saved(id text primary key default gen_random_uuid()::text,uid text not null references account,gid text references team,lid text references listing,revision int,url text,title text,price int,note text,tracking text default 'Сохранено',check((lid is null)<>(url is null)));
create unique index saved_once on saved(coalesce(gid,uid),coalesce(lid,url));
create table vote(sid text references saved on delete cascade,uid text references account,choice text,note text,revision int,primary key(sid,uid));
create table request(id text primary key default gen_random_uuid()::text,lid text not null references listing,uid text not null references account,gid text references team,revision int not null,participants text[] not null,details jsonb not null,state text not null,submitted boolean default false,done boolean default false,slot timestamptz,proposer text references account, approvals text[] not null default '{}',version int default 1,cid text unique references chat);
create unique index pending on request(lid,coalesce(gid,uid)) where not done;
create index outgoing on request(gid,uid,done);
create table event(id serial primary key,rid text not null references request,actor text references account,body text not null,created timestamptz default now());
create index journal on event(rid,id);
create table report(id text primary key default gen_random_uuid()::text,uid text references account,target text not null,kind text not null,reason text not null,context text not null,state text default 'Открыта',created timestamptz default now(),unique(uid,target,kind));
create index queue on report(state,created);
create table audit(id serial primary key,actor text references account,target text not null,action text not null,reason text not null,created timestamptz default now());
