type GoInstance = {
	importObject: WebAssembly.Imports;
	run: (instance: WebAssembly.Instance) => Promise<void>;
};
type GoConstructor = new () => GoInstance;
type WasmHandle = { go: GoInstance; instance: WebAssembly.Instance };

let wasmExec: Promise<GoConstructor> | null = null;

function asGoConstructor(value: unknown): GoConstructor | null {
	return typeof value === "function" ? (value as GoConstructor) : null;
}

function loadWasmExec(): Promise<GoConstructor> {
	if (wasmExec === null) {
		wasmExec = new Promise((resolve, reject) => {
			const present = asGoConstructor(Reflect.get(globalThis, "Go"));
			if (present !== null) {
				resolve(present);
				return;
			}
			const script = document.createElement("script");
			script.src = "/islands/wasm_exec.js";
			script.addEventListener("load", () => {
				const loaded = asGoConstructor(Reflect.get(globalThis, "Go"));
				if (loaded === null) {
					wasmExec = null;
					script.remove();
					reject(
						new Error(
							"spira-island: /islands/wasm_exec.js loaded without the Go class",
						),
					);
					return;
				}
				resolve(loaded);
			});
			script.addEventListener("error", () => {
				wasmExec = null;
				script.remove();
				reject(new Error("spira-island: failed to load /islands/wasm_exec.js"));
			});
			document.head.append(script);
		});
	}
	return wasmExec;
}

function basename(entry: string): string {
	const parts = entry.split("/");
	return parts[parts.length - 1] ?? entry;
}

export function loader(entry: string): () => Promise<{ default: unknown }> {
	return async () => {
		const Go = await loadWasmExec();
		const go = new Go();
		const source = fetch(`/islands/${basename(entry)}`);
		const result = await WebAssembly.instantiateStreaming(
			source,
			go.importObject,
		);
		return {
			default: { go, instance: result.instance } satisfies WasmHandle,
		};
	};
}

function isWasmHandle(value: unknown): value is WasmHandle {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	if (!("go" in value) || !("instance" in value)) {
		return false;
	}
	const go = (value as { go: unknown }).go;
	return (
		typeof go === "object" &&
		go !== null &&
		"run" in go &&
		typeof (go as { run: unknown }).run === "function"
	);
}

let hostSeq = 0;

const mountGeneration = new WeakMap<HTMLElement, number>();

function allocateHostId(target: HTMLElement): string {
	if (target.id !== "") {
		return target.id;
	}
	const doc = target.ownerDocument;
	do {
		hostSeq += 1;
	} while (doc.getElementById(`spira-wasm-${hostSeq}`) !== null);
	target.id = `spira-wasm-${hostSeq}`;
	return target.id;
}

export function mount(
	target: HTMLElement,
	component: unknown,
	props: Record<string, unknown>,
	rawProps?: string,
	onError?: (error: unknown) => void,
): undefined {
	if (!isWasmHandle(component)) {
		throw new Error(
			"spira-island: wasm island module is not a loaded instance",
		);
	}
	const hostId = allocateHostId(target);
	Reflect.set(globalThis, "__spiraIsland", {
		hostId,
		props: rawProps ?? JSON.stringify(props),
	});
	const fallback = Array.from(target.childNodes);
	for (const child of fallback) {
		child.remove();
	}
	const generation = (mountGeneration.get(target) ?? 0) + 1;
	mountGeneration.set(target, generation);
	Promise.resolve(component.go.run(component.instance)).catch(
		(error: unknown) => {
			if (mountGeneration.get(target) !== generation) {
				return;
			}
			if (onError !== undefined) {
				onError(error);
				return;
			}
			if (!target.isConnected) {
				return;
			}
			for (const child of Array.from(target.childNodes)) {
				child.remove();
			}
			for (const child of fallback) {
				target.append(child);
			}
			console.error(
				`spira-island: wasm island ${target.getAttribute("entry") || target.id} failed to run: ${String(error)}`,
				error,
			);
		},
	);
	// The Go program runs until the page goes away and go.run() cannot be
	// cancelled, so a removed wasm island has no per-island resource to release.
	return undefined;
}
