create table departure_check(period text references tenure,uid text references account,task text,primary key(period,uid,task));
alter table comparison add column version int not null default 1;
