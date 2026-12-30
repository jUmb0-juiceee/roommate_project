create table bond(
 id text primary key default gen_random_uuid()::text, period text not null references tenure,
 author text not null references account,created timestamptz not null default now(),cancelled boolean not null default false,
 contributions int[] not null, confirmed text[] not null default '{}');
create unique index bond_active on bond(period) where not cancelled;
create table bond_event(
 id text primary key default gen_random_uuid()::text,bid text not null references bond,author text not null references account,
 created timestamptz not null default now(),kind text not null check(kind in ('Возврат','Удержание')),
 reason text not null,shares int[] not null,approved text[] not null,
 state text not null default 'Предложено' check(state in ('Предложено','Принято','Отклонено')),resolved_by text references account);
create unique index pending_bond on bond_event(bid) where state='Предложено';
