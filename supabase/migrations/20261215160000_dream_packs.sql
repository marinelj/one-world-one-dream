-- Dream packs: people buy more dreams with Stripe. Run this after the first 3 SQL files.
--
-- Prices (set by the owner on 14 Dec 2026, replacing the old 99 CNY for 10 plan):
--   * 1 dream free at sign-up (already in the foundation file).
--   * dreams_5: 5 dreams for $6.99.
--   * dreams_8: 8 dreams for $9.99.
-- One dream = one dream made into a film. Prices live in web/lib/packs.ts on the server; the browser only names a pack.
--
-- How a purchase works (all writes use the secret key, so browsers can never add credits):
--   1. /api/checkout makes a 'pending' order, then a Stripe Checkout Session for exactly that order.
--   2. Stripe tells /api/stripe/webhook when it is paid. The server asks Stripe for the session again
--      and calls fulfill_dream_pack(), which adds the dreams once. Calling it twice, or at the same time
--      from the webhook and the thank-you page, still adds them only once.
--   3. A full refund in Stripe takes back the dreams that are still unspent (refund_dream_pack).

-- ---------------------------------------------------------------------------
-- 1. Orders: amounts in the smallest unit of any currency (cents for USD), no more CNY defaults.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'amount_fen') then
    alter table public.orders rename column amount_fen to amount_minor;
  end if;
end;
$$;

alter table public.orders
  alter column pack drop default,
  alter column dreams drop default,
  alter column amount_minor drop default,
  alter column currency drop default;

alter table public.orders add column if not exists livemode boolean;
alter table public.orders add column if not exists payment_ref text;
alter table public.orders add column if not exists refunded_at timestamptz;

comment on table public.orders is 'Dream packs bought with Stripe. provider_ref = the Checkout Session id (cs_...), payment_ref = the PaymentIntent id (pi_...). amount_minor is in cents. Only the server writes here.';
comment on column public.orders.amount_minor is 'Price in the smallest unit of the currency (699 = $6.99).';
comment on column public.orders.livemode is 'false = Stripe test mode (no real money).';

-- One order per Checkout Session, and a quick way from a refund back to its order.
create unique index if not exists orders_provider_ref_key on public.orders (provider, provider_ref) where provider_ref is not null;
create index if not exists orders_payment_ref_idx on public.orders (payment_ref) where payment_ref is not null;

-- The database itself refuses a second credit row for the same order.
create unique index if not exists credit_ledger_one_pack_per_order on public.credit_ledger (order_id) where reason = 'pack';
create unique index if not exists credit_ledger_one_refund_per_order on public.credit_ledger (order_id) where reason = 'refund';

-- ---------------------------------------------------------------------------
-- 2. Paid: add the pack's dreams once. Server only (secret key).
--    Checks that the session, amount and currency are the ones the server asked Stripe for.
--    Returns {"status": "paid" | "refunded", "added": n}.
-- ---------------------------------------------------------------------------
create or replace function public.fulfill_dream_pack(
  p_order_id uuid,
  p_session_id text,
  p_amount_minor integer,
  p_currency text,
  p_livemode boolean,
  p_payment_ref text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders%rowtype;
begin
  -- The row lock makes the webhook and the thank-you page wait for each other.
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0001', hint = 'order_not_found';
  end if;
  if o.provider is distinct from 'stripe' or o.provider_ref is distinct from p_session_id then
    raise exception 'order_session_mismatch' using errcode = 'P0001', hint = 'order_session_mismatch';
  end if;
  if o.status in ('paid', 'refunded') then
    return jsonb_build_object('status', o.status, 'added', 0);
  end if;
  if o.amount_minor is distinct from p_amount_minor or lower(o.currency) is distinct from lower(p_currency) then
    raise exception 'order_amount_mismatch' using errcode = 'P0001', hint = 'order_amount_mismatch';
  end if;

  update public.orders
     set status = 'paid', paid_at = now(), livemode = p_livemode, payment_ref = p_payment_ref
   where id = o.id;
  insert into public.credit_ledger (user_id, delta, reason, order_id, note)
  values (o.user_id, o.dreams, 'pack', o.id, o.pack || case when p_livemode then '' else ' (Stripe test mode)' end)
  on conflict (order_id) where reason = 'pack' do nothing;
  return jsonb_build_object('status', 'paid', 'added', o.dreams);
end;
$$;

revoke execute on function public.fulfill_dream_pack(uuid, text, integer, text, boolean, text) from public, anon, authenticated;
grant execute on function public.fulfill_dream_pack(uuid, text, integer, text, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Not paid (session expired, or a slow payment failed): close the order. Server only.
-- ---------------------------------------------------------------------------
create or replace function public.fail_dream_pack(p_order_id uuid, p_session_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  st text;
begin
  update public.orders set status = 'failed'
   where id = p_order_id and provider = 'stripe' and provider_ref = p_session_id and status = 'pending'
  returning status into st;
  if st is null then
    select status into st from public.orders where id = p_order_id;
  end if;
  return st;
end;
$$;

revoke execute on function public.fail_dream_pack(uuid, text) from public, anon, authenticated;
grant execute on function public.fail_dream_pack(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Fully refunded in Stripe: mark the order and take back the pack's dreams that are still
--    unspent (never more than the pack, never below 0). Server only. Returns the dreams taken back,
--    or null when no paid order has this payment.
-- ---------------------------------------------------------------------------
create or replace function public.refund_dream_pack(p_payment_ref text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders%rowtype;
  balance integer;
  take integer;
begin
  select * into o from public.orders where provider = 'stripe' and payment_ref = p_payment_ref for update;
  if not found then
    return null;
  end if;
  if o.status = 'refunded' then
    return 0;
  end if;
  if o.status <> 'paid' then
    return null;
  end if;
  -- Same lock as spend_dream_credit, so a film can't spend the dreams while we take them back.
  perform pg_advisory_xact_lock(hashtextextended(o.user_id::text, 0));
  select coalesce(sum(delta), 0) into balance from public.credit_ledger where user_id = o.user_id;
  take := least(o.dreams, greatest(balance, 0));
  update public.orders set status = 'refunded', refunded_at = now() where id = o.id;
  if take > 0 then
    insert into public.credit_ledger (user_id, delta, reason, order_id, note)
    values (o.user_id, -take, 'refund', o.id, 'Pack refunded in Stripe')
    on conflict (order_id) where reason = 'refund' do nothing;
  end if;
  return take;
end;
$$;

revoke execute on function public.refund_dream_pack(text) from public, anon, authenticated;
grant execute on function public.refund_dream_pack(text) to service_role;
