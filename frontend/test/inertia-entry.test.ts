import { resolve } from "node:path";
import { progress } from "@inertiajs/core";
import { build } from "vite";
import { beforeAll, describe, expect, test, vi } from "vitest";

const buildTimeoutMs = 120_000;

describe("Inertia first visit", () => {
	const message = "Your order is ready";

	beforeAll(async () => {
		const page = {
			component: "Fixtures/Probe",
			props: { errors: {}, message },
			url: "/",
			version: "",
		};
		document.body.innerHTML = `<script data-page="app" type="application/json">${JSON.stringify(page)}</script><div id="app"></div>`;
		await import("../src/inertia");
	}, buildTimeoutMs);

	test("renders a page prop from the initial JSON script in the app root", () => {
		expect(document.querySelector("#app h1")?.textContent).toBe(message);
	});

	test("creates the progress bar without injecting a style element", () => {
		vi.useFakeTimers();
		try {
			progress.hide();
			progress.set(0.25);
			expect(document.querySelector("#nprogress .bar")).not.toBeNull();
			expect(document.querySelector("style")).toBeNull();
		} finally {
			progress.remove();
			progress.reveal();
			vi.useRealTimers();
		}
	});
});

test(
	"mounts in the root named by the page script",
	async () => {
		vi.resetModules();
		const page = {
			component: "Fixtures/Probe",
			props: { errors: {}, message: "Custom mount ready" },
			url: "/",
			version: "",
		};
		document.body.innerHTML = `<script data-page="custom-root" type="application/json">${JSON.stringify(page)}</script><div id="custom-root"></div>`;
		await import("../src/inertia");
		expect(document.querySelector("#custom-root h1")?.textContent).toBe(
			"Custom mount ready",
		);
	},
	buildTimeoutMs,
);

test.each([0, 2])("rejects %i page scripts before mounting", async (count) => {
	vi.resetModules();
	const script = '<script data-page="app" type="application/json">{}</script>';
	document.body.innerHTML = `${script.repeat(count)}<div id="app"></div>`;
	await expect(import("../src/inertia")).rejects.toThrow(
		`Expected 1 Inertia page script, found ${count}`,
	);
	expect(document.querySelector("#app")?.textContent).toBe("");
});

test(
	"emits separate manifest entries and a stylesheet for Inertia",
	async () => {
		const result = await build({
			configFile: resolve(__dirname, "../vite.config.ts"),
			logLevel: "silent",
			build: { write: false },
		});
		const outputs = (Array.isArray(result) ? result : [result]).flatMap(
			(output) => ("output" in output ? output.output : []),
		);
		const manifest = outputs.find(
			(asset) =>
				asset.type === "asset" && asset.fileName === ".vite/manifest.json",
		);
		if (manifest?.type !== "asset" || typeof manifest.source !== "string") {
			throw new Error("Vite did not emit a manifest");
		}
		const entries = JSON.parse(manifest.source);
		expect(entries).toMatchObject({
			"src/entry.ts": { isEntry: true },
			"src/inertia.ts": {
				isEntry: true,
				css: expect.arrayContaining([expect.stringMatching(/\.css$/)]),
			},
		});
		expect(entries).not.toHaveProperty(["test/fixtures/pages/Probe.svelte"]);
	},
	buildTimeoutMs,
);
