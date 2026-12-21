import { readFileSync } from "node:fs"
import { join } from "node:path"
import { stripTypeScriptTypes } from "node:module"
import { strict as assert } from "node:assert"
import { setImmediate as tick } from "node:timers/promises"
const root = process.argv[2] || "."
const url = js => "data:text/javascript;base64," + Buffer.from(js).toString("base64")
const adapter = url("export function mount(target, component, props) { return component(target, props) }")
function buildModule(template) {
  const source = name => stripTypeScriptTypes(readFileSync(join(root, template
    ? "cmd/spira/templates/frontend-src-"+name.replaceAll("/","-")+".ts.tmpl"
    : "frontend/src/"+name+".ts"),"utf8"))
  const wasm = url(source("adapters/wasm") + (template ? "\n" : ""))
  return url(source("island").replace(/"\.\/adapters\/(\w+)"/g, (_, key) => JSON.stringify(key === "wasm" ? wasm : adapter)))
}
const faults = [], rejected = []
const originalError = console.error
console.error = msg => faults.push(msg)
process.on("unhandledRejection", e => rejected.push(e.message))
async function run(template) {
  const connected = []
  globalThis.document = {getElementById(id){return connected.find(e=>e.id === id) ?? null}}
  globalThis.HTMLElement = class {
    id = ""
    attrs = new Map()
    childNodes = [{remove:()=>{this.childNodes=[]}}]
    getAttribute(k){return this.attrs.get(k) ?? null}
    mount(){connected.push(this); this.isConnected=true; this.connectedCallback()}
    remove(){connected.splice(connected.indexOf(this),1); this.isConnected=false; this.disconnectedCallback()}
  }
  globalThis.customElements = {get(){},define(){}}
  const {defineIslands, SpiraIslandElement} = await import(buildModule(template))
  async function attach(name,loader,props="{}") {
    defineIslands({[name]:loader})
    const el = new SpiraIslandElement()
    el.attrs = new Map(Object.entries({entry:name,props,when:"load"}))
    el.mount()
    await tick()
    return el
  }
  const result = {}
  const existing = {id:"spira-wasm-1",textContent:"untouched"}
  connected.push(existing)
  const runner = run => async () => ({default:{go:{run},instance:{}}})
  const target = await attach("ticker.wasm",runner(async () => {
    document.getElementById(globalThis.__spiraIsland.hostId).textContent = "ticker"
  }))
  result.ids = [existing.id,target.id,existing.textContent,target.textContent ?? ""]
  for (const raw of ["{}", "{,", ""]) {
    faults.length = 0
    let loads = 0
    const host = await attach("hello.svelte", async () => {
      loads++
      return {default: () => {}}
    }, raw)
    result["props "+JSON.stringify(raw)] = [loads,host.childNodes.length,faults.length]
    host.remove()
  }
  for (const during of [true,false]) {
    let releases = 0
    const host = await attach("cleanup.svelte", async () => ({default: t => {
      if(during) t.remove()
      return () => {releases++}
    }}))
    if(!during) host.remove()
    await tick()
    result[during ? "detachDuring" : "detachAfter"] = releases
  }
  for (const value of ["9007199254740991","9007199254740993","9223372036854775807"]) {
    await attach("number.wasm",runner(async () => {}),'{"initial":'+value+'}')
    result[value] = globalThis.__spiraIsland.props
  }
  for (const mode of ["loader","badHandle","start"]) {
    faults.length = rejected.length = 0
    const el = await attach("startup.wasm",mode==="loader"
      ? async () => {throw Error("unavailable")}
      : mode==="badHandle" ? async () => ({default:{}})
      : runner(async () => {throw Error("startup failed")}))
    result[mode] = [el.childNodes.length,faults.length,rejected.length]
  }
  console.log(template ? "Scaffold template" : "Workspace",result)
  assert.deepEqual(result.ids,["spira-wasm-1","spira-wasm-1","ticker",""])
  assert.deepEqual(result['props ""'],[1,0,0])
  assert.deepEqual(result['props "{}"'],[1,0,0])
  assert.deepEqual(result['props "{,"'],[0,1,1])
  assert.equal(result.detachDuring,0)
  assert.equal(result.detachAfter,1)
  assert.equal(result["9007199254740991"],'{"initial":9007199254740991}')
  assert.equal(result["9007199254740993"],'{"initial":9007199254740992}')
  assert.equal(result["9223372036854775807"],'{"initial":9223372036854776000}')
  assert.deepEqual(result.loader,[1,1,0])
  assert.deepEqual(result.badHandle,[0,1,0])
  assert.deepEqual(result.start,[0,0,1])
}
try {
  await run(false)
  await run(true)
} finally {
  console.error = originalError
}
