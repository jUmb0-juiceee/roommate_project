-- Only people added in the same transaction as creation (demo fixtures) share period 1.
create or replace function first_tenure() returns trigger language plpgsql as $$
begin
 insert into tenure(gid,epoch,people) select new.gid,1,array[new.uid] from team where id=new.gid and epoch=1
 on conflict(gid,epoch) do update set people=array_append(tenure.people,new.uid) where tenure.started=now();
 return new;
end $$;
