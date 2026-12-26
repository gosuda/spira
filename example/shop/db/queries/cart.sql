-- name: UpsertCartItem :execrows
INSERT INTO cart_items (owner_kind, owner_key, product_id, quantity, line_token)
VALUES (?, ?, ?, ?, ((random() & 4611686018427387903) | 1099511627776))
ON CONFLICT (owner_kind, owner_key, product_id)
DO UPDATE SET quantity = cart_items.quantity + excluded.quantity;

-- name: ListCartItems :many
SELECT cart_items.id, sqlc.embed(products), cart_items.quantity, cart_items.line_token
FROM cart_items
JOIN products ON products.id = cart_items.product_id
WHERE cart_items.owner_kind = ? AND cart_items.owner_key = ?
ORDER BY cart_items.id;

-- name: CountCartItems :one
SELECT COUNT(*) AS count
FROM cart_items
WHERE owner_kind = ? AND owner_key = ?;

-- name: RemoveCartItem :execrows
DELETE FROM cart_items
WHERE line_token = ? AND line_token > 0 AND owner_kind = ? AND owner_key = ?;

-- name: ClearCart :execrows
DELETE FROM cart_items
WHERE owner_kind = ? AND owner_key = ?;
