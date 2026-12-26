import { onCleanup } from "solid-js";
import { defineIslands, type IslandTable } from "../src/island";
import reactDisposableDefault, {
	reactDisposable,
	resetReactDisposable,
} from "./fixtures/Disposable.react";
import solidDisposableDefault, {
	resetSolidDisposable,
	solidDisposable,
} from "./fixtures/Disposable.solid";
import svelteDisposableDefault from "./fixtures/Disposable.svelte";
import {
	resetSvelteDisposable,
	svelteDisposable,
} from "./fixtures/disposable-svelte";

let syncMounts = 0;
let syncCleanups = 0;
let syncLoads = 0;
let syncBox: HTMLElement | null = null;
let syncRemoveOnly = false;
let syncMoved = false;

function SyncMovingSolid() {
	syncMounts++;
	if (!syncMoved) {
		syncMoved = true;
		const host = document.querySelector("spira-island");
		if (host) {
			host.remove();
			if (!syncRemoveOnly) {
				syncBox?.append(host);
			}
		}
	}
	onCleanup(() => {
		syncCleanups++;
	});
	const span = document.createElement("span");
	span.textContent = "solid sync go 0";
	return span;
}

const table: IslandTable = {
	"example/shop/disposable.react.tsx": () =>
		Promise.resolve({ default: reactDisposableDefault }),
	"example/shop/disposable.solid.tsx": () =>
		Promise.resolve({ default: solidDisposableDefault }),
	"example/shop/disposable.svelte": () =>
		Promise.resolve({ default: svelteDisposableDefault }),
	"example/shop/sync-moving.solid.tsx": () => {
		syncLoads++;
		return Promise.resolve({ default: SyncMovingSolid });
	},
};

defineIslands(table);

function island(entry: string): HTMLElement {
	const el = document.createElement("spira-island");
	el.setAttribute("entry", entry);
	el.setAttribute("props", "{}");
	el.setAttribute("when", "load");
	document.body.append(el);
	return el;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("island disposal", () => {
	beforeEach(() => {
		document.body.innerHTML = "";
		syncMounts = 0;
		syncCleanups = 0;
		syncLoads = 0;
		syncBox = null;
		syncRemoveOnly = false;
		syncMoved = false;
	});

	test("removing a Solid island disposes its reactive root", async () => {
		resetSolidDisposable();
		const el = island("example/shop/disposable.solid.tsx");
		await vi.waitFor(() => {
			expect(el.querySelector("span")).not.toBeNull();
		});
		await vi.waitFor(() => {
			expect(solidDisposable.effectRuns).toBeGreaterThan(0);
		});
		const span = el.querySelector("span");
		expect(span?.textContent).toBe("solid go 0");
		const runs = solidDisposable.effectRuns;
		el.remove();
		await vi.waitFor(() => {
			expect(solidDisposable.cleaned).toBe(true);
		});
		solidDisposable.setGo?.(1);
		await sleep(20);
		expect(span?.textContent).toBe("solid go 0");
		expect(solidDisposable.effectRuns).toBe(runs);
		expect(solidDisposable.cleanups).toBe(1);
	});

	test("removing a React island unmounts its root", async () => {
		resetReactDisposable();
		const el = island("example/shop/disposable.react.tsx");
		await vi.waitFor(() => {
			expect(el.querySelector("span")).not.toBeNull();
		});
		await vi.waitFor(() => {
			expect(reactDisposable.effectRuns).toBeGreaterThan(0);
		});
		const span = el.querySelector("span");
		expect(span?.textContent).toBe("react go 0");
		expect(reactDisposable.lastGo).toBe(0);
		const runs = reactDisposable.effectRuns;
		el.remove();
		await vi.waitFor(() => {
			expect(reactDisposable.cleaned).toBe(true);
		});
		reactDisposable.setGo?.(1);
		await sleep(20);
		expect(span?.textContent).toBe("react go 0");
		expect(reactDisposable.effectRuns).toBe(runs);
		expect(reactDisposable.lastGo).toBe(0);
		expect(reactDisposable.cleanups).toBe(1);
	});

	test("removing a Svelte island unmounts its component", async () => {
		resetSvelteDisposable();
		const el = island("example/shop/disposable.svelte");
		await vi.waitFor(() => {
			expect(el.querySelector("span")).not.toBeNull();
		});
		await vi.waitFor(() => {
			expect(svelteDisposable.effectRuns).toBeGreaterThan(0);
		});
		const span = el.querySelector("span");
		expect(span?.textContent).toBe("svelte go 0");
		const runs = svelteDisposable.effectRuns;
		el.remove();
		await vi.waitFor(() => {
			expect(svelteDisposable.cleaned).toBe(true);
		});
		svelteDisposable.setGo?.(1);
		await sleep(20);
		expect(span?.textContent).toBe("svelte go 0");
		expect(svelteDisposable.effectRuns).toBe(runs);
		expect(svelteDisposable.cleanups).toBe(1);
	});

	test("synchronously moving a Solid island during mount mounts once and disposes on removal", async () => {
		syncBox = document.createElement("div");
		document.body.append(syncBox);
		const el = island("example/shop/sync-moving.solid.tsx");
		await vi.waitFor(() => {
			expect(syncBox?.contains(el)).toBe(true);
		});
		await vi.waitFor(() => {
			expect(el.querySelector("span")).not.toBeNull();
		});
		await sleep(20);
		expect(el.querySelector("span")?.textContent).toBe("solid sync go 0");
		expect(syncMounts).toBe(1);
		expect(syncLoads).toBe(1);
		expect(syncCleanups).toBe(0);
		expect(syncBox?.contains(el)).toBe(true);
		expect(el.isConnected).toBe(true);
		el.remove();
		await vi.waitFor(() => {
			expect(syncCleanups).toBe(1);
		});
		await sleep(20);
		expect(syncMounts).toBe(1);
		expect(syncLoads).toBe(1);
		expect(syncCleanups).toBe(1);
	});

	test("synchronously removing a Solid island during mount disposes once and reinsertion remounts", async () => {
		syncRemoveOnly = true;
		const el = island("example/shop/sync-moving.solid.tsx");
		await vi.waitFor(() => {
			expect(syncCleanups).toBe(1);
		});
		expect(el.isConnected).toBe(false);
		expect(syncMounts).toBe(1);
		expect(syncLoads).toBe(1);
		await sleep(20);
		expect(syncCleanups).toBe(1);
		document.body.append(el);
		await vi.waitFor(() => {
			expect(syncMounts).toBe(2);
		});
		await vi.waitFor(() => {
			expect(el.querySelector("span")).not.toBeNull();
		});
		await sleep(20);
		expect(el.querySelector("span")?.textContent).toBe("solid sync go 0");
		expect(syncLoads).toBe(2);
		expect(syncMounts).toBe(2);
		expect(syncCleanups).toBe(1);
		el.remove();
		await vi.waitFor(() => {
			expect(syncCleanups).toBe(2);
		});
		await sleep(20);
		expect(syncLoads).toBe(2);
		expect(syncMounts).toBe(2);
		expect(syncCleanups).toBe(2);
	});
});
