create or replace function archive_decision() returns trigger language plpgsql as $$
begin
 if tg_table_name='agreement' then
 insert into decision(gid,kind,snapshot) values(old.gid,tg_table_name,to_jsonb(old));
 else
 insert into decision(gid,sid,kind,snapshot) select gid,id,tg_table_name,to_jsonb(old) from saved where id=old.sid;
 end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
