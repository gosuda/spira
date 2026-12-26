INSERT OR REPLACE INTO cart_items (id, owner_kind, owner_key, product_id, quantity) SELECT id, owner_kind, owner_key, product_id, quantity FROM cart_items_rebuild;
