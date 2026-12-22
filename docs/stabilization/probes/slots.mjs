import { strict as assert } from "node:assert"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { stripTypeScriptTypes } from "node:module"

const root = process.argv[2] || "."
const id = i => "s0123456789abcdef-" + i
const paths = ["frontend/src/slots.ts","cmd/spira/templates/frontend-src-slots.ts.tmpl"]
function scenario(install, count, nested, reverse) {
  let pending = false, callback
  globalThis.MutationObserver = class {
    constructor(cb) { this.cb = cb }
    observe() { callback = this.cb }
  }
  function notify() { if (callback) pending = true }
  const stats = {queries:0,entries:0,reads:0,moves:0}
  const visible = []
  function slot(i) {
    const s = {
      value:"pending", childNodes:[{remove(){s.childNodes = []; notify()}}],
      getAttribute(k) { assert.equal(k,"id"); stats.reads++; return id(i) },
      append(value) {
        if (typeof value === "object") visible.push(value)
        else assert.equal(value,i)
        this.value = value
        stats.moves++
        notify()
      },
    }
    return s
  }
  const slots = Array.from({length:count},(_,i)=>slot(i))
  visible.push(...(nested ? slots.slice(0,1) : slots))
  const templates = slots.map((_,i)=>({
    dataset:{spiraSlot:id(i)}, content:{childNodes:[nested && slots[i+1] ? slots[i+1] : i]},
    remove() { this.removed = true; notify() },
  }))
  if(reverse) templates.reverse()
  const fixture = {
    querySelectorAll(selector) {
      if (selector === "template[data-spira-slot]") return templates.filter(t=>!t.removed)
      assert.equal(selector,"spira-slot")
      stats.queries++
      stats.entries += visible.length
      return visible.slice()
    }
  }
  install(fixture)
  for(let i=0;pending && i<10;i++) { pending=false; callback() }
  assert(!pending)
  const remaining = templates.filter(t=>!t.removed).length
  const last = slots.at(-1).value
  if(!nested) {
    assert.deepEqual(stats,{queries:count,entries:count**2,reads:count*(count+1)/2,moves:count})
    assert.equal(remaining,0)
    return stats
  }
  assert.equal(remaining, reverse ? count-1 : 0)
  assert.equal(last,reverse ? "pending" : count-1)
  return {remaining,last}
}
for (const path of paths) {
  const src = stripTypeScriptTypes(readFileSync(join(root,path),"utf8"))
  const {installSlotMover} = await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"))
  console.log(path)
  for (const n of [128,256]) console.log("siblings",n,scenario(installSlotMover,n,false,false))
  for (const n of [2,3]) {
    console.log("levels",n,"parent first",scenario(installSlotMover,n,true,false),
      "child first",scenario(installSlotMover,n,true,true))
  }
}
