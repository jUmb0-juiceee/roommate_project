alter table asset drop constraint asset_purpose_check,
 add constraint asset_purpose_check check(purpose in ('photo','chat','private')),
 add column receipt text references work_item on delete set null,
 add column external_id text references saved on delete set null,
 add constraint private_usage check(num_nonnulls(receipt,external_id)<=case when purpose='private' then 1 else 0 end);
create index asset_receipts on asset(receipt) where receipt is not null;
create index asset_external on asset(external_id) where external_id is not null;
