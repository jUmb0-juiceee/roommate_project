alter table account add column analytics_opt_out boolean not null default false;
create table product_actor(
 uid text primary key references account(id) on delete cascade,
 id uuid not null unique default gen_random_uuid()
);
create table product_event(
 id bigint generated always as identity primary key,
 actor uuid not null references product_actor(id) on delete cascade,
 operation uuid not null,
 environment text not null check(environment in ('test','demo','development','production')),
 name text not null check(name in ('user_registered','profile_completed','interest_sent','mutual_match_created','message_sent','group_created','group_member_joined','viewing_scheduled','repayment_confirmed')),
 version smallint not null check(version=1),
 occurred timestamptz not null,
 recorded timestamptz not null default clock_timestamp(),
 unique(actor,name,operation)
);
create index product_sequence on product_event(environment,actor,name,occurred,id);
create index product_cohort on product_event(environment,name,occurred);
create index product_expiry on product_event(recorded);
