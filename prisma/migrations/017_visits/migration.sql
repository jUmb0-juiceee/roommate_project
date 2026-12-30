alter table request add column proposals text[] not null default '{}',add column preferences jsonb not null default '{}',add column alerted boolean not null default false;
create index live_visits on request(slot) where not done and state='Просмотр подтверждён';
