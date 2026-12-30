alter table visit_check drop constraint visit_check_item_check;
alter table visit_check add check(item between 0 and 14);
create table request_note(rid text references request,uid text references account,body text not null,primary key(rid,uid));
create table import_log(id serial primary key,uid text not null references account,created timestamptz not null default now(),reports jsonb not null);
create table saved_label(sid text references saved on delete cascade,uid text references account,folder text not null,note text not null,tags text not null,primary key(sid,uid));
create table published_price(lid text references listing,revision int,rent int not null,created timestamptz not null default now(),primary key(lid,revision));
insert into published_price select id,revision,rent,updated from listing where state='Опубликовано';
create function capture_price() returns trigger language plpgsql as $$
begin
 if new.state='Опубликовано' then insert into published_price(lid,revision,rent) values(new.id,new.revision,new.rent) on conflict do nothing; end if;
 return new;
end $$;
create trigger price_version after insert or update on listing for each row execute function capture_price();
create table listing_view(lid text references listing,uid text references account,visited timestamptz not null default now(),views int not null default 1,primary key(lid,uid));
create index recent_listing on listing_view(uid,visited desc);
create function known_monthly(l listing,n int) returns bigint language sql immutable as $$
 select l.rent::bigint*(case when l.kind='Место' then n else 1 end)+(l.details->>'regular')::int+case when l.details->>'utilities'='Отдельно' then (l.details->>'utility')::int else 0 end
$$;
