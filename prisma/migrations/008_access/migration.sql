-- A new membership starts a new private workspace.
alter table team add column epoch int not null default 1;
alter table reader add column floor_id int not null default 0;
update reader r set floor_id=coalesce((select max(id) from message where cid=m.gid and created<m.joined),0)
from member m where r.uid=m.uid and r.cid=m.gid;
create function reset_invitations() returns trigger language plpgsql as $$
begin
 if new.leader is distinct from old.leader or new.epoch<>old.epoch or not (old.recruiting <@ new.recruiting) then
 delete from invite where gid=new.id;
 end if;
 return new;
end $$;
create trigger consent after update on team for each row execute function reset_invitations();
delete from invite i where (select count(*) from member where gid=i.gid)>1;
