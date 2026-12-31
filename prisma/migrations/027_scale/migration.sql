-- Preserve exhaustive ranking for legacy profiles whose denormalized budget differs.
create index discovery_budget_drift on account(city)
where state='Активна' and status='active' and (profile->>'budget') is distinct from budget::text;

create table request_bucket (
  bucket text primary key,
  hits bigint not null check (hits > 0),
  expires timestamptz not null
);
create index request_bucket_expiry on request_bucket(expires);
