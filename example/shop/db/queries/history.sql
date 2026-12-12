-- name: ListOrderHistory :many
SELECT id, status, total, created_at
FROM orders
WHERE user_id = ? AND status LIKE ? AND id <= ?
ORDER BY id DESC
LIMIT ?;

-- name: OrderTotals :one
SELECT COUNT(*) AS count, CAST(COALESCE(SUM(total), 0) AS INTEGER) AS amount
FROM orders
WHERE user_id = ? AND status LIKE ?;

-- name: ShopperCartQuantity :one
SELECT CAST(COALESCE(SUM(quantity), 0) AS INTEGER) AS quantity
FROM cart_items
WHERE owner_kind = 'user' AND owner_key = ?;

-- name: SaveOrderNote :execrows
UPDATE orders SET note = ?, version = version + 1
WHERE id = ? AND user_id = ?;
