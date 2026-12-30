alter table routine add column payer text references account, add column method text not null default 'Поровну',add column weights int[] not null default '{}', add column version int not null default 1;
alter table occurrence add column people text[],add column method text not null default 'Поровну',add column weights int[] not null default '{}';
update occurrence o set people=r.people from routine r where r.id=o.series;
