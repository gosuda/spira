import { strict as assert } from "node:assert"
import { DatabaseSync } from "node:sqlite"
import { readFileSync, mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const root = process.argv[2] || "."
const source = readFileSync(join(root, "ai/session/sql.lgo"), "utf8")
const block = source.split("func sqliteSessionStmts() sessionStmts {")[1].split("\n}")[0]
const sql = Object.fromEntries([...block.matchAll(/^\s*(\w+):\s*("[^"]+"),/gm)].map(m => [m[1], JSON.parse(m[2])]))
const temp = mkdtempSync(join(tmpdir(), "spira-sql-"))
try {
  const path = join(temp,"events.sqlite")
  const reader = new DatabaseSync(path), writer = new DatabaseSync(path)
  console.log("SQLite", reader.prepare("select sqlite_version() as v").get().v)
  for (const key of ["createSessions","createEvents","createIdx"]) writer.exec(sql[key])
  const run = (key, ...p) => writer.prepare(sql[key]).run(...p)
  run("insertNew","s",1,1000,1)
  function append(version, entries) {
    writer.exec("BEGIN")
    assert.equal(run("bump",version+1,"s",version,2).changes,1)
    for (const [id,type] of entries) {
      const message = type === "MESSAGE"
      const parts = message ? JSON.stringify({role:"assistant",parts:[{kind:"text",text:id}]}) : "[]"
      run("insert",id,"s",2,type,message ? "assistant" : "",parts)
    }
    writer.exec("COMMIT")
  }
  const boundary = () => reader.prepare(sql.newestBoundary).get("s","COMPACTION",1)?.seq ?? 0
  const visible = cursor => reader.prepare(sql.selectAfter).all("s",cursor).filter(r=>r.event_type==="MESSAGE").map(r=>r.id)
  append(1,[["old","MESSAGE"]])
  const old = boundary(), before = visible(old)
  append(2,[["cut","COMPACTION"],["summary","MESSAGE"]])
  const mixed = visible(old), after = visible(boundary())
  assert.deepEqual(before, ["old"])
  assert.deepEqual(mixed, ["old","summary"])
  assert.deepEqual(after, ["summary"])
  console.log("SQLStore.Active query schedule, message IDs", {before,mixed,after})
  reader.close()
  writer.close()
} finally {
  rmSync(temp,{recursive:true,force:true})
}
const db = new DatabaseSync(":memory:")
db.exec("CREATE TABLE spira_migrations (name text primary key, applied_at text not null)")
const filenames = ["001.up.sql","001-a.up.sql"].sort()
const plan = filenames.map(s => s.slice(0,-7))
for(const name of plan) db.prepare("INSERT INTO spira_migrations VALUES(?,?)").run(name,"2026-01-01T00:00:00Z")
const ledger = db.prepare("SELECT name FROM spira_migrations ORDER BY name").all().map(r=>r.name)
assert.deepEqual(plan,["001-a","001"])
assert.deepEqual(ledger,["001","001-a"])
assert.deepEqual(ledger.map(s=>s+".up.sql").sort(),filenames)
console.log("Migration ordering", {plan,ledger})
db.exec("CREATE TABLE t(id INTEGER PRIMARY KEY, name TEXT)")
db.prepare("INSERT INTO t(id,name,name) VALUES (?,?,?)").run(1,"alpha","beta")
const stored = db.prepare("SELECT name FROM t WHERE id=1").get().name
assert.equal(stored,"alpha")
console.log("Duplicate column insert", {stored})
const other = new DatabaseSync(":memory:")
assert.equal(other.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='t'").get().n,0)
console.log("Private memory, table t on connection 2", false)
other.close()
db.close()
