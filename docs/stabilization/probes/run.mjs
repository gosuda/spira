import { readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { strict as assert } from "node:assert"

if (process.argv.length !== 3) throw Error("Use node docs/stabilization/probes/run.mjs . from the repository root")
const root = resolve(process.argv[2])
const here = fileURLToPath(new URL(".",import.meta.url))
const inputs = JSON.parse(readFileSync(join(here,"inputs.json"),"utf8"))
for(const [name,want] of Object.entries(inputs)) {
  const bytes = readFileSync(join(root,name))
  const got = createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")
  assert.equal(got,want,"Source differs from the pinned Git blob for "+name)
}
console.log("Verified Git blobs",Object.keys(inputs).length)
for(const name of ["sqlite","boundaries","shop","islands","slots"]) {
  const result = spawnSync(process.execPath,[join(here,name+".mjs"),root],{encoding:"utf8",timeout:30000})
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(name+" failed\n"+result.stderr)
  const normalize = text => text.replaceAll("\r\n","\n").trimEnd()
  const identical = normalize(result.stdout) === normalize(readFileSync(join(here,name+".expected.txt"),"utf8"))
  assert(identical, name+" output differs from the capture. Inspect the standalone run.")
  console.log(name, "assertions passed, output matches")
}
