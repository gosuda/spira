import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount as mountWasm } from "../src/adapters/wasm";
import { defineIslands } from "../src/island";
import { installSlotMover } from "../src/slots";

const repoRoot = resolve(import.meta.dirname, "../..");

function normalizeForParity(src: string): string {
	return src
		.replace(/\nexport function tableFromGlob[\s\S]*?\n\}\n/, "\n")
		.replace(
			/\n\t\/\/ The Go program runs until the page goes away[\s\S]*?resource to release\.\n/,
			"\n",
		)
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function readPair(srcRel: string, tmplRel: string) {
	return {
		src: normalizeForParity(readFileSync(resolve(repoRoot, srcRel), "utf8")),
		tmpl: normalizeForParity(readFileSync(resolve(repoRoot, tmplRel), "utf8")),
	};
}

describe("scaffold template parity", () => {
	it("keeps slots.ts, island.ts, and wasm.ts in parity with cmd/spira/templates", () => {
		const slots = readPair(
			"frontend/src/slots.ts",
			"cmd/spira/templates/frontend-src-slots.ts.tmpl",
		);
		expect(slots.tmpl).toBe(slots.src);

		const island = readPair(
			"frontend/src/island.ts",
			"cmd/spira/templates/frontend-src-island.ts.tmpl",
		);
		expect(island.tmpl).toBe(island.src);

		const wasm = readPair(
			"frontend/src/adapters/wasm.ts",
			"cmd/spira/templates/frontend-src-adapters-wasm.ts.tmpl",
		);
		expect(wasm.tmpl).toBe(wasm.src);
	});
});

describe("hardened runtime behaviors", () => {
	afterEach(() => {
		document.body.innerHTML = "";
		vi.restoreAllMocks();
	});

	it("rejects explicit empty props without loading and preserves fallback", async () => {
		const loader = vi.fn(async () => ({ default: () => undefined }));
		const entry = "features/empty-props-parity.ts";
		defineIslands({ [entry]: loader });

		const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
		const host = document.createElement("spira-island");
		host.setAttribute("entry", entry);
		host.setAttribute("props", "");
		host.setAttribute("when", "load");
		host.textContent = "fallback";
		document.body.appendChild(host);

		await Promise.resolve();
		await Promise.resolve();

		expect(loader).not.toHaveBeenCalled();
		expect(host.textContent).toBe("fallback");
		expect(errSpy).toHaveBeenCalledTimes(1);
	});

	it("resolves nested child-before-parent templates in one slot pass", () => {
		const root = document.createElement("div");
		root.innerHTML = `<spira-slot id="outer"></spira-slot>
<template data-spira-slot="inner"><span>leaf</span></template>
<template data-spira-slot="outer"><spira-slot id="inner"></spira-slot></template>`;
		installSlotMover(root);
		expect(root.querySelector("spira-slot spira-slot")?.textContent).toBe(
			"leaf",
		);
	});

	it("skips occupied wasm host IDs, preserves raw int64 props, and reports async rejection", async () => {
		const taken = document.createElement("div");
		taken.id = "spira-wasm-1";
		document.body.appendChild(taken);

		const host = document.createElement("div");
		document.body.appendChild(host);

		const raw = '{"id":9007199254740993}';
		let seenProps = "";
		const onError = vi.fn();

		const handle = {
			instance: {} as WebAssembly.Instance,
			go: {
				run: () => {
					const info = (
						globalThis as unknown as {
							__spiraIsland?: { target?: string; props?: string };
						}
					).__spiraIsland;
					seenProps = info?.props ?? "";
					return Promise.reject(new Error("boom"));
				},
			},
		};

		mountWasm(host, handle, JSON.parse(raw), raw, onError);
		await new Promise((r) => setTimeout(r, 0));

		expect(host.id).not.toBe("spira-wasm-1");
		expect(seenProps).toBe(raw);
		expect(onError).toHaveBeenCalledTimes(1);
	});
});
