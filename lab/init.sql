-- Runs only in the isolated lab cluster, never in the ROOMMATE migration chain.
create table lab_identity(id text primary key, cluster_id bigint not null);
insert into lab_identity select 'roommate-lab-v1',system_identifier from pg_control_system();
create table review(id uuid primary key, revision int not null, data jsonb not null);
create table history(id uuid,revision int,data jsonb not null,primary key(id,revision));
create table prepared(id text primary key,created timestamptz not null default now(),version int not null);
revoke connect on database room_lab from public;
create database room_demo;
\getenv runtime LAB_RUNTIME
create role lab_runtime login password :'runtime';
revoke connect on database room_demo from public;
