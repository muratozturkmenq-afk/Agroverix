begin;

create table if not exists public.farmer_inventory_adjustments (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 item_id uuid not null,
 adjustment_date date not null default current_date check(adjustment_date between date '2000-01-01' and date '2200-12-31'),
 quantity numeric(18,6) not null check(quantity>0 and quantity<=1000000000000),
 quantity_unit text not null check(quantity_unit in ('kg','ton','g','L','ml','adet','m','m³')),
 stock_quantity numeric(20,6) not null check(stock_quantity>0 and stock_quantity<=1000000000000),
 reason text not null check(length(btrim(reason)) between 1 and 1000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(item_id,user_id) references public.farmer_inventory_items(id,user_id) on delete cascade
);

create index if not exists farmer_inventory_adjustments_owner_date
 on public.farmer_inventory_adjustments(user_id,adjustment_date desc,created_at desc);
create index if not exists farmer_inventory_adjustments_item_date
 on public.farmer_inventory_adjustments(item_id,adjustment_date);

alter table public.farmer_inventory_adjustments enable row level security;
alter table public.farmer_inventory_adjustments force row level security;
drop policy if exists inventory_adjustments_owner on public.farmer_inventory_adjustments;
create policy inventory_adjustments_owner on public.farmer_inventory_adjustments
 for all to authenticated
 using(user_id=(select auth.uid()))
 with check(user_id=(select auth.uid()));

revoke all on public.farmer_inventory_adjustments from public,anon,authenticated;
grant select,insert,update,delete on public.farmer_inventory_adjustments to authenticated;

create or replace function public.agroverix_inventory_adjustment_stock_trigger()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
 v_owner uuid;
 v_old_item uuid;
 v_new_item uuid;
 v_base text;
 v_unit text;
 v_quantity numeric;
begin
 if tg_op<>'INSERT' then
  v_old_item:=old.item_id;
  v_owner:=old.user_id;
 end if;
 if tg_op<>'DELETE' then
  v_new_item:=new.item_id;
  v_owner:=new.user_id;
  if tg_op='UPDATE' and (new.user_id<>old.user_id or new.id<>old.id) then
   raise exception 'Kayıt sahibi değiştirilemez.';
  end if;
 end if;
 if auth.uid() is not null and auth.uid()<>v_owner then
  raise exception 'Bu stok hesabına ait değil.';
 end if;

 perform id from public.farmer_inventory_items
 where id in(v_old_item,v_new_item)
 order by id
 for update;

 if tg_op<>'DELETE' then
  select base_unit into v_base
  from public.farmer_inventory_items
  where id=v_new_item and user_id=v_owner;
  if not found then raise exception 'Stok ürünü bulunamadı.'; end if;

  v_unit:=new.quantity_unit;
  if public.agroverix_inventory_base(v_unit) is distinct from v_base then
   raise exception 'Düşme birimi seçilen ürünün stok birimiyle uyumlu değil.';
  end if;
  v_quantity:=round(new.quantity*public.agroverix_inventory_factor(v_unit),6);
  if v_quantity is null or not(v_quantity>0 and v_quantity<=1000000000000) then
   raise exception 'Stoktan düşülecek miktar geçersiz.';
  end if;
  new.stock_quantity:=v_quantity;
  new.updated_at:=now();
 end if;

 if tg_op='UPDATE' and v_old_item=v_new_item then
  perform public.agroverix_inventory_adjust(v_new_item,v_owner,old.stock_quantity-new.stock_quantity);
 else
  if tg_op<>'INSERT' then
   perform public.agroverix_inventory_adjust(v_old_item,v_owner,old.stock_quantity);
  end if;
  if tg_op<>'DELETE' then
   perform public.agroverix_inventory_adjust(v_new_item,v_owner,-new.stock_quantity);
  end if;
 end if;

 if tg_op='DELETE' then return old; end if;
 return new;
end;
$$;
revoke all on function public.agroverix_inventory_adjustment_stock_trigger() from public,anon,authenticated;
drop trigger if exists inventory_adjustment_stock on public.farmer_inventory_adjustments;
create trigger inventory_adjustment_stock
 before insert or update or delete on public.farmer_inventory_adjustments
 for each row execute function public.agroverix_inventory_adjustment_stock_trigger();

do $$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime')
  and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='farmer_inventory_adjustments') then
  alter publication supabase_realtime add table public.farmer_inventory_adjustments;
 end if;
end $$;

commit;