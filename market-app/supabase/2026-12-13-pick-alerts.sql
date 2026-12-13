-- Top pick alerts (13 Dec 2026, Pro): a phone notification the moment a new top pick goes live (ebay_value.py
-- notify_pro). One on/off setting per account, default on, shown under Profile › Phone notifications once this is run.
-- Before it's run, every Pro member with notifications on gets the alert. Safe to run more than once.
alter table public.notify_prefs add column if not exists pick boolean not null default true;
