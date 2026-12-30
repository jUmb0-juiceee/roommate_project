insert into module(name) values ('Инвентарь'),('Проблемы'),('Бюджет');
create table spending_limit(period text references tenure,scope text not null,month_start date not null,category text not null,amount int not null check(amount>0),primary key(period,scope,month_start,category));
