alter table public.farmer_inventory_purchases
  add column if not exists expiry_date date;

CREATE OR REPLACE FUNCTION public.agroverix_save_inventory_purchase(p_purchase jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_owner uuid:=auth.uid();v_item uuid;v_id uuid;v_base text;v_unit text;v_expiry date;
begin
 if v_owner is null then raise exception 'Önce hesabına giriş yap.';end if;
 v_item:=nullif(p_purchase->>'item_id','')::uuid;v_id:=nullif(p_purchase->>'id','')::uuid;
 v_unit:=p_purchase->>'purchased_unit';
 if v_unit in('torba','şişe') then v_unit:=p_purchase->>'package_unit';end if;
 v_base:=public.agroverix_inventory_base(v_unit);
 if v_base is null then raise exception 'Geçerli bir alışveriş birimi seç.';end if;
 v_expiry:=nullif(p_purchase->>'expiry_date','')::date;
 if v_item is null then
  insert into public.farmer_inventory_items(user_id,name,brand,category,base_unit)
  values(v_owner,btrim(p_purchase->>'name'),btrim(coalesce(p_purchase->>'brand','')),coalesce(p_purchase->>'category','other'),v_base)
  on conflict(user_id,lower(btrim(name)),lower(btrim(brand)),base_unit,category) do update set updated_at=now()
  returning id into v_item;
 else
  perform 1 from public.farmer_inventory_items where id=v_item and user_id=v_owner;
  if not found then raise exception 'Ürün bulunamadı veya hesabına ait değil.';end if;
 end if;
 if v_id is null then
  insert into public.farmer_inventory_purchases(user_id,item_id,supplier,purchase_date,purchased_quantity,purchased_unit,package_quantity,package_unit,quantity,total_cost,notes,expiry_date)
  values(v_owner,v_item,btrim(p_purchase->>'supplier'),(p_purchase->>'purchase_date')::date,(p_purchase->>'purchased_quantity')::numeric,p_purchase->>'purchased_unit',nullif(p_purchase->>'package_quantity','')::numeric,nullif(p_purchase->>'package_unit',''),1,(p_purchase->>'total_cost')::numeric,nullif(btrim(p_purchase->>'notes'),''),v_expiry) returning id into v_id;
 else
  update public.farmer_inventory_purchases set item_id=v_item,supplier=btrim(p_purchase->>'supplier'),purchase_date=(p_purchase->>'purchase_date')::date,purchased_quantity=(p_purchase->>'purchased_quantity')::numeric,purchased_unit=p_purchase->>'purchased_unit',package_quantity=nullif(p_purchase->>'package_quantity','')::numeric,package_unit=nullif(p_purchase->>'package_unit',''),total_cost=(p_purchase->>'total_cost')::numeric,notes=nullif(btrim(p_purchase->>'notes'),''),expiry_date=v_expiry where id=v_id and user_id=v_owner;
  if not found then raise exception 'Alışveriş kaydı bulunamadı.';end if;
 end if;
 return v_id;
end $function$;
