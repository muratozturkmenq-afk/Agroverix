-- Preserve the owner-checked, privileged purchase writer after adding expiry_date.
ALTER FUNCTION public.agroverix_save_inventory_purchase(jsonb) SECURITY DEFINER;
