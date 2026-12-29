create table listing_import(uid text references account,source text,lid text unique not null references listing, fingerprint text not null, attested timestamptz not null default now(),primary key(uid,source));
create index listing_owner_state on listing(owner,state);
create index message_sender on message(uid,id);
create index message_attachments on message(attachment) where attachment is not null;
create index account_avatar on account(avatar) where avatar is not null;
