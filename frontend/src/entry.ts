import htmx from "htmx.org";
import "htmx-ext-sse";
import { loader as wasmLoader } from "./adapters/wasm";
import { defineIslands, tableFromGlob } from "./island";
import { installLiveUpdates } from "./live";
import { installSlotMover } from "./slots";

htmx.config.allowEval = false;
installLiveUpdates();

const islandModules = import.meta.glob(
	"../../example/**/islands/*.{svelte,react.tsx,solid.tsx}",
);

const wasmIslands = import.meta.glob("../../example/**/islands/*.wasm", {
	query: "?url",
	import: "default",
});
const wasmTable = Object.fromEntries(
	Object.keys(wasmIslands).map((path) => {
		const entry = path.replace(/^\.\.\/\.\.\//, "");
		return [entry, wasmLoader(entry)];
	}),
);

defineIslands({ ...tableFromGlob(islandModules), ...wasmTable });
installSlotMover();
