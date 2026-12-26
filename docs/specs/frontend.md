# frontend

The `frontend` workspace builds the browser code for islands, slots, htmx and Inertia. The server does not run React, Svelte or Solid.

## Interface

File layout:

- `package.json`, `pnpm-lock.yaml`, `biome.json`, `tsconfig.json`
- `vite.config.ts`, `vitest.config.ts`
- `src/entry.ts`, `src/island.ts`, `src/live.ts`, `src/slots.ts`
- `src/adapters/react.ts`, `src/adapters/svelte.ts`, `src/adapters/solid.ts`, `src/adapters/wasm.ts`
- `src/inertia.ts`, `src/inertia.css`
- `test/island.test.ts`, `test/island-glob.test.ts`, `test/island-move.test.ts`, `test/island-dispose.test.ts`, `test/live.test.ts`, `test/wasm.test.ts`, `test/wasm-retry.test.ts`, `test/wasm-runtime.test.ts`, `test/entry.test.ts`, `test/corpus.test.ts`, `test/production-build.test.ts`, `test/dom-stubs.ts`, `test/inertia-entry.test.ts`, `test/inertia-corpus.test.ts`
- `test/fixtures/`, including `Counter.react.tsx`, `Counter.svelte`, `Counter.solid.tsx`, `pages/Probe.svelte`, and `wasm/ticker/main.lgo` with `wasm/ticker/go.mod`

Scripts in `package.json`:

- `check` runs `biome check . && tsc --noEmit && vitest run`
- `build` runs `vite build`
- `dev` runs `vite`

Exported TypeScript names:

```ts
export type IslandModule = { default: unknown }
export type IslandLoader = () => Promise<IslandModule>
export function tableFromGlob(modules: Record<string, unknown>): IslandTable
export type IslandTable = Record<string, IslandLoader>
export type IslandCleanup = () => void
export type IslandMount = (
	target: HTMLElement,
	component: unknown,
	props: Record<string, unknown>,
) => IslandCleanup | undefined
export class SpiraIslandElement extends HTMLElement
export function defineIslands(table: IslandTable): void
export function installSlotMover(root?: ParentNode): void
// src/live.ts
export function installLiveUpdates(): void
 // src/adapters/react.ts, src/adapters/svelte.ts and src/adapters/solid.ts
 export function mount(target: HTMLElement, component: unknown, props: Record<string, unknown>): IslandCleanup
 // src/adapters/wasm.ts
 export function mount(target: HTMLElement, component: unknown, props: Record<string, unknown>): undefined
 export function loader(entry: string): () => Promise<{ default: unknown }>
 ```
 `mount` is exported from each adapter. The React, Svelte and Solid adapters return a cleanup that releases the mount. The wasm adapter returns `undefined` because a started Go program has no per-island release. `loader` is exported from `src/adapters/wasm.ts`. `installSlotMover` defaults `root` to `document`. `installLiveUpdates` is exported from `src/live.ts` and wires the htmx event-stream handling for live regions.


## Requirements

### Build

- `check` MUST run Biome, `tsc --noEmit` and Vitest.
- `build` MUST run `vite build`.
- `dev` MUST run `vite`.
- The Vite build MUST write a manifest.
- The Vite build MUST write files to `dist`.
- The Vite build MUST use `src/entry.ts` and `src/inertia.ts` as its inputs.
- The dev server MUST allow `SPIRA_ORIGIN` when that value is set.
- The dev server MUST allow `http://localhost:8080` when `SPIRA_ORIGIN` is unset.
- The Svelte plugin MUST apply only to `*.svelte`.
- The React plugin MUST apply only to `*.react.tsx`.
- The Solid plugin MUST apply only to `*.solid.tsx`.
- TypeScript MUST set `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- Tests MUST run under happy-dom.
- `test/wasm-runtime.test.ts` MUST run in the Node environment with a happy-dom `Window`, because `WebAssembly.instantiateStreaming` accepts only Node's `Response`.

### Islands and slots

- `entry.ts` MUST import `htmx.org` and `htmx-ext-sse`.
- `entry.ts` MUST set `htmx.config.allowEval` to false.
- The `sse` extension MUST be registered with htmx when `entry.ts` loads.
- The island glob MUST be `../../example/**/islands/*.{svelte,react.tsx,solid.tsx}`.
- An island key MUST be the module path with the `../../` prefix removed.
- The client MUST follow the island and slot rules in [wire-contract](wire-contract.md).
- `defineIslands` MUST define the custom element `spira-island` once.
- `when="load"` MUST start the load when the element connects.
- `when="visible"` MUST start the load on the first intersection.
- `when="idle"` MUST start the load in `requestIdleCallback`.
- A missing table entry MUST log one error that names the entry.
- A missing table entry MUST leave the fallback in place.
 - Before a successful mount, the element MUST remove its child nodes.
 - A removed island MUST dispose its mount in a microtask unless it reconnects first.
 - A moved island MUST keep its mount without remounting and without disposing.
 - A stale load that resolves after its island moved MUST NOT mount.
 - A moved wasm island MUST NOT start a second Go program.
- The React adapter MUST call `createRoot(target).render(createElement(component, props))`.
- The Svelte adapter MUST call Svelte 5 `mount` with `target` and `props`.
- The Solid adapter MUST call `render` with the component and `target`.
- A `.wasm` entry MUST load `/islands/wasm_exec.js` once and MUST request it again after a failed load.
- A `.wasm` entry MUST instantiate `/islands/` plus the file name of the entry.
- The wasm mount MUST set `globalThis.__spiraIsland` to `{ hostId, props }`.
- `hostId` MUST be the element id.
- `props` in that object MUST be the JSON text of the parsed props.
- When the element has no id, the wasm mount MUST assign `spira-wasm-<n>`.
- A failed wasm load MUST log one error that names the entry.
- A failed wasm load MUST leave the fallback in place.
- `installSlotMover` MUST move each `template[data-spira-slot]` into the `spira-slot` with the same id.
- The slot match MUST compare the id attribute byte for byte.
- `installSlotMover` MUST move a template that is already in the tree.
- `installSlotMover` MUST move a template that is added after that call.

### Inertia

- The Inertia entry MUST call `createInertiaApp` from `@inertiajs/svelte`.
- The adapter MUST read the first page from the only `<script data-page="ID" type="application/json">` element.
- The adapter MUST mount in the element whose id matches `ID`. The default id is `app`.
- If the script is missing, has an empty id or appears more than once, the adapter MUST stop before mounting.
- The page glob MUST be `../../example/**/pages/**/*.svelte`.
- A component name MUST have the form `<Feature>/<Name>`.
- The entry MUST capitalize the first character of the feature directory to obtain `<Feature>`.
- The entry MUST use the path below `pages/` without the `.svelte` extension to obtain `<Name>`.
- The entry MUST set `progress.includeCSS` to false.
- The production build MUST list the progress stylesheet in the manifest entry for `src/inertia.ts`.
- The production build MUST NOT include test page components.

## Proof

- `test/island.test.ts` mounts a React, Svelte and Solid fixture through `spira-island` and checks that a click changes the text.
- That file also proves a missing entry, a bad `when` value, malformed props and a non-object props value. Each case logs one error and keeps the fallback.
- `moves template content into the matching spira-slot` proves the slot mover.
- `treats the slot id as a value, not a selector` proves the byte-for-byte id match.
- `leaves a template with no matching slot in place` proves that an unknown slot id does not remove the template.
- `test/island-glob.test.ts` proves glob paths derive repository-relative island keys.
- `test/wasm.test.ts` proves the host object, the assigned id, the cleared fallback and a failed fetch.
- `test/wasm-retry.test.ts` proves a second island requests `wasm_exec.js` again after the first load fails.
- `test/wasm-runtime.test.ts` proves the real toolchain runtime mounts the built ticker module through `spira-island` and writes the props value into its host.
- `test/entry.test.ts` proves `spira-island` is defined and the `sse` extension is registered after `entry.ts` loads.
- `test/corpus.test.ts` checks the slot and island lines of `wire/corpus.jsonl` against the client.
- `test/inertia-entry.test.ts` mounts a page from the first-visit document and checks its prop.
- That file also tests progress without an injected stylesheet and checks the two production manifest entries.
- `test/inertia-corpus.test.ts` checks the responses in `wire/inertia.jsonl` with the official Inertia client.

## Not in scope

- The server does not render React, Svelte or Solid. Each of those needs a JavaScript runtime.
- The entry glob does not include `.wasm`. A caller can still pass a wasm loader to `defineIslands`.

## Stabilization contracts (#67, #68, #89)

- Missing `props` defaults to `"{}"`; an explicit empty `props=""` attribute is invalid JSON (zero loads, fallback preserved, one `console.error`). Disconnection during `adapter.mount` schedules disposal.
- `wasm.ts` validates the start handle (`go.run` function), skips occupied `spira-wasm-<n>` host IDs via `ownerDocument.getElementById`, passes the raw validated JSON string (`rawProps ?? JSON.stringify(props)`) to preserve 64-bit integer precision, and attaches a rejection handler to `go.run(...)` that logs the error and restores fallback if connected and empty.
- `slots.ts` indexes `<spira-slot>` targets by exact ID once per batch, discards targets outside `root.contains(slot)`, adds newly revealed slots incrementally, loops until no pending template can resolve (supporting child-before-parent nested templates), and starts `MutationObserver` before the initial sweep.
