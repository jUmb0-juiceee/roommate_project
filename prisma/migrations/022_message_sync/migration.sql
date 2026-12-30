alter table chat add column sync_rev int not null default 0;
alter table message add column sync_rev int not null default 0;
create index message_delta on message(cid,sync_rev);
-- Serialize sequence allocation within a conversation, including edits and reaction changes.
create function message_rev() returns trigger language plpgsql as $$
begin
 update chat set sync_rev=sync_rev+1 where id=new.cid returning sync_rev into new.sync_rev;
 return new;
end $$;
create trigger stamp_message before insert or update on message for each row execute function message_rev();
create function refresh_quotes() returns trigger language plpgsql as $$
begin
 update message set sync_rev=sync_rev where reply=new.id and cid=new.cid;
 return new;
end $$;
create index message_quotes on message(reply) where reply is not null;
create trigger changed_quote after update of body on message for each row when(old.body is distinct from new.body) execute function refresh_quotes();
create function refresh_reaction() returns trigger language plpgsql as $$
begin
 update message set sync_rev=sync_rev where id=coalesce(new.mid,old.mid);
 return null;
end $$;
create trigger changed_reaction after insert or update or delete on reaction for each row execute function refresh_reaction();
