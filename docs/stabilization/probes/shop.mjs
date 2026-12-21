import { strict as assert } from "node:assert"
import { DatabaseSync } from "node:sqlite"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

const folder = join(process.argv[2] ?? ".", "example/shop/db")
const read = path => readFileSync(join(folder, path), "utf8")
const steps = readdirSync(join(folder, "migrations")).filter(s => s.endsWith(".up.sql")).sort()
assert.equal(steps.length, 7)
const queries = read("queries/cart.sql")
const generated = read("store/cart.sql.lgo")
function query(name) {
  const src = queries.split("-- name: " + name + " :execrows\n")[1].split(";")[0]
  const runtime = generated.split("const " + name + "Query = `")[1].split("`")[0]
  assert.equal(src, runtime)
  return src
}
const upsert = query("UpsertCartItem")
const remove = query("RemoveCartItem")
const clear = query("ClearCart")
for (const control of [false, true]) {
  const db = new DatabaseSync(":memory:")
  db.exec("PRAGMA foreign_keys=ON")
  for (const name of steps) {
    let sql = read("migrations/"+name)
    if (control && name.startsWith("0004_")) {
      assert.match(sql, /INTEGER PRIMARY KEY,/)
      sql = sql.replace("INTEGER PRIMARY KEY,", "INTEGER PRIMARY KEY AUTOINCREMENT,")
    }
    db.exec(sql)
  }
  db.exec("INSERT INTO products VALUES (1,'a',10,5,'2026-01-01'),(2,'b',20,5,'2026-01-01')")
  const write = (product, qty=1) => db.prepare(upsert).run("user","7",product,qty)
  const del = id => db.prepare(remove).run(id,"user","7").changes
  const item = () => db.prepare("SELECT id,product_id,quantity FROM cart_items").get()
  const output = []
  for (const replacement of [2,1]) {
    for (const via of ["remove","clear"]) {
      db.exec("BEGIN")
      write(1)
      const first = item().id
      write(1,2)
      assert.equal(item().quantity,3)
      assert.equal(item().id, first)
      assert.equal(via === "remove" ? del(first) : db.prepare(clear).run("user","7").changes,1)
      assert.equal(del(first),0)
      write(replacement)
      const next = item().id
      const stale = del(first)
      assert.equal(stale,control ? 0 : 1)
      assert.equal(item()?.product_id, control ? replacement : undefined)
      if (control) assert.equal(del(next),1)
      output.push({via,replacement,first,next,stale})
      db.exec("ROLLBACK")
    }
  }
  console.log(control ? "Fresh schema control with AUTOINCREMENT" : "Shop SQL as checked in",output)
  db.close()
}

const db = new DatabaseSync(":memory:")
db.exec(`CREATE TABLE items(id INTEGER NOT NULL PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE picks(item_id INTEGER NOT NULL);
INSERT INTO picks VALUES (10),(20);
INSERT INTO items VALUES (10,'red');`)
function project(operator) {
  const stmt = db.prepare(`SELECT items.id,items.name FROM picks ${operator} JOIN items
    ON items.id=picks.item_id ORDER BY picks.item_id`)
  const names = stmt.columns().map(c=>[c.table,c.name])
  const rows = stmt.all().map(r=>[r.id,r.name])
  return {names,rows}
}
const left = project("LEFT"), inner = project("INNER")
assert.deepEqual(left.names,inner.names)
assert.deepEqual(left.names,[["items","id"],["items","name"]])
assert.deepEqual(inner.rows,[[10,"red"]])
assert.deepEqual(left.rows,[[10,"red"],[null,null]])
console.log("Projection names",left.names,"LEFT",left.rows,"INNER",inner.rows)
db.close()
