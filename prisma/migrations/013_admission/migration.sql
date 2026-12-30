alter table invite add column ready boolean not null default true;
update invite i set ready=false where (select count(*) from member where gid=i.gid)>1;
alter table member add column leaves_on date;
alter table team add column living boolean not null default false;
create table demo_extension(name text primary key);
create table milestone(uid text references account,stage text,created timestamptz not null default now(),primary key(uid,stage));
create function record_stage() returns trigger language plpgsql as $$
begin
 if tg_table_name='account' then
 if tg_op='INSERT' then insert into milestone(uid,stage) values(new.id,'Регистрация') on conflict do nothing; end if;
 if new.state='Активна' then insert into milestone(uid,stage) values(new.id,'Активная анкета') on conflict do nothing; end if;
 elsif tg_table_name='interest' then
 if new.kind='like' then insert into milestone(uid,stage) values(new.src,'Интерес') on conflict do nothing; end if;
 elsif tg_table_name='chat' then
 if new.a is not null then insert into milestone(uid,stage) values(new.a,'Совпадение'),(new.b,'Совпадение') on conflict do nothing; end if;
 elsif tg_table_name='member' then
 if (select count(*) from member where gid=new.gid)>=2 then insert into milestone(uid,stage) select uid,'Группа' from member where gid=new.gid on conflict do nothing; end if;
 elsif tg_table_name='message' then
 insert into milestone(uid,stage) values(new.uid,'Сообщение') on conflict do nothing;
 elsif tg_table_name='saved' then
 insert into milestone(uid,stage) values(new.uid,'Избранное') on conflict do nothing;
 elsif tg_table_name='request' then
 if new.submitted then insert into milestone(uid,stage) select unnest(new.participants),'Заявка' on conflict do nothing; end if;
 if new.state in ('Просмотр подтверждён','Посмотрели','Заселились') then insert into milestone(uid,stage) select unnest(new.participants),new.state on conflict do nothing; end if;
 end if;
 return new;
end $$;
create trigger registration_stage after insert on account for each row execute function record_stage();
create trigger activation_stage after update of state on account for each row when (new.state='Активна') execute function record_stage();
create trigger interest_stage after insert or update on interest for each row execute function record_stage();
create trigger pair_stage after insert on chat for each row execute function record_stage();
create trigger member_stage after insert on member for each row execute function record_stage();
create trigger message_stage after insert on message for each row execute function record_stage();
create trigger saved_stage after insert on saved for each row execute function record_stage();
create trigger application_stage after insert or update of state on request for each row execute function record_stage();
