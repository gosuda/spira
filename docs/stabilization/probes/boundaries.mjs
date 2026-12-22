import { strict as assert } from "node:assert"
import { DatabaseSync } from "node:sqlite"
import { readFileSync, mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const source = readFileSync(join(process.argv[2] || ".", "ai/session/sql.lgo"), "utf8")
const block = source.split("func sqliteSessionStmts() sessionStmts {")[1].split("\n}")[0]
const sql = Object.fromEntries([...block.matchAll(/^\s*(\w+):\s*("[^"]+"),/gm)].map(m => [m[1], JSON.parse(m[2])]))
const dir = mkdtempSync(join(tmpdir(),"spira-visibility-"))
const path = join(dir, "sessions.db")
const writer = new DatabaseSync(path)
const reader = new DatabaseSync(path)
try {
  for (const key of ["createSessions","createEvents","createIdx"]) writer.exec(sql[key])
  const run = (key,...args) => writer.prepare(sql[key]).run(...args)
  const version = new Map()
  const commit = (s, ids) => {
    const v = version.get(s) ?? 1
    writer.exec("BEGIN")
    if (!version.has(s)) run("insertNew",s,1,1000,v)
    assert.equal(run("bump",v+1,s,v,2).changes,1)
    for(const id of ids) {
      const marker = id.startsWith("cut")
      const parts = marker ? "[]" : JSON.stringify({role:"assistant",parts:[{kind:"text",text:id}]})
      run("insert",id,s,2,marker?"COMPACTION":"MESSAGE",marker?"":"assistant",parts)
    }
    writer.exec("COMMIT")
    version.set(s,v+1)
  }
  const cursor = s => reader.prepare(sql.newestBoundary).get(s,"COMPACTION",1)?.seq ?? 0
  const visible = rows => rows.filter(r=>r.event_type==="MESSAGE").map(r=>r.id)
  const read = (s,c) => reader.prepare(sql.selectAfter).all(s,c)
  const merged = reader.prepare(`SELECT id, event_type FROM spira_session_events
    WHERE session_id = ? AND seq > COALESCE(
      (SELECT MAX(seq) FROM spira_session_events WHERE session_id = ? AND event_type = 'COMPACTION'),0)
    ORDER BY seq`)
  const cases = [
    ["no compaction",[["reply"]],["old","reply"]],
    ["one boundary",[["cut1","a"]],["a"]],
    ["empty summary",[["cut1"]],[]],
    ["empty then reply",[["cut1"],["reply"]],["reply"]],
    ["two boundaries",[["cut1","a"],["cut2","b"],["reply"]],["b","reply"]],
  ]
  let i=0
  for (const [label,batches,expected] of cases) {
    const s = "test-"+i++
    commit(s,["old"])
    const old = cursor(s)
    assert.deepEqual(visible(read(s,old)),["old"])
    for (const b of batches) commit(s,b)
    commit("other",["cutOther","unrelated"])
    const rows = read(s,old)
    const current = visible(rows)
    const trimmed = visible(rows.slice(rows.findLastIndex(r=>r.event_type==="COMPACTION")+1))
    const single = visible(merged.all(s,s))
    assert.deepEqual(current,label==="no compaction" ? expected : ["old",...batches.flat().filter(x=>!x.startsWith("cut"))])
    assert.deepEqual(trimmed,expected)
    assert.deepEqual(single,expected)
    assert.deepEqual(visible(read(s,cursor(s))),expected)
    console.log(label,{current,trimmed,single})
  }
} finally {
  reader.close()
  writer.close()
  rmSync(dir,{recursive:true,force:true})
}
