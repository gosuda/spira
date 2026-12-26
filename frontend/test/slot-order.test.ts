import { installSlotMover } from "../src/slots";

const parent = "s0123456789abcdef-0";
const child = "s0123456789abcdef-1";
const grandchild = "s0123456789abcdef-2";
const outer = `<template data-spira-slot="${parent}"><spira-slot id="${child}">pending</spira-slot></template>`;
const middle = `<template data-spira-slot="${child}"><spira-slot id="${grandchild}">pending</spira-slot></template>`;
const inner = `<template data-spira-slot="${grandchild}">ready</template>`;

const twoLevel = [
	["parent first", outer + middle],
	["child first", middle + outer],
] as const;

const threeLevel = [
	["outer first", outer + middle + inner],
	["inner first", inner + middle + outer],
	["middle first", middle + outer + inner],
] as const;

for (const [order, templates] of twoLevel) {
	test(`resolve existing two-level fragments, ${order}`, async () => {
		const root = document.createElement("div");
		root.innerHTML = `<spira-slot id="${parent}">wait</spira-slot>${templates}`;
		installSlotMover(root);
		await vi.waitFor(() => {
			expect(root.querySelector("spira-slot spira-slot")?.textContent).toBe(
				"pending",
			);
			expect(root.querySelector("template[data-spira-slot]")).toBeNull();
		});
	});
}

for (const [order, templates] of threeLevel) {
	test(`resolve existing three-level fragments, ${order}`, async () => {
		const root = document.createElement("div");
		root.innerHTML = `<spira-slot id="${parent}">wait</spira-slot>${templates}`;
		installSlotMover(root);
		await vi.waitFor(() => {
			expect(
				root.querySelector("spira-slot spira-slot spira-slot")?.textContent,
			).toBe("ready");
			expect(root.querySelector("template[data-spira-slot]")).toBeNull();
		});
	});
}

test("keep an orphan slot pending", async () => {
	const root = document.createElement("div");
	root.innerHTML = `<spira-slot id="sffffffffffffffff-9">wait</spira-slot>${inner}`;
	installSlotMover(root);
	await Promise.resolve();
	await vi.waitFor(() => {
		expect(root.querySelector("template[data-spira-slot]")).not.toBeNull();
	});
	expect(
		root.querySelector(`spira-slot[id="sffffffffffffffff-9"]`)?.textContent,
	).toBe("wait");
	expect(root.querySelector("template[data-spira-slot]")).not.toBeNull();
});

test("resolve a 33-level chain innermost first in one drain", () => {
	const ids = Array.from(
		{ length: 33 },
		(_, index) => `s${String(index).padStart(16, "0")}-${index}`,
	);
	const templates = ids
		.map((id, index) => {
			const next = ids[index + 1];
			const content = next
				? `<spira-slot id="${next}">pending</spira-slot>`
				: "ready";
			return `<template data-spira-slot="${id}">${content}</template>`;
		})
		.reverse();
	const root = document.createElement("div");
	root.innerHTML = `<spira-slot id="${ids[0]}">wait</spira-slot>${templates.join("")}`;
	installSlotMover(root);
	const slots = root.querySelectorAll("spira-slot");
	expect(slots).toHaveLength(33);
	expect(slots.item(slots.length - 1)?.textContent).toBe("ready");
	expect(root.querySelector("template[data-spira-slot]")).toBeNull();
});

test("index visible slots once per batch with 128 pairs", () => {
	const ids = Array.from(
		{ length: 128 },
		(_, index) => `s${String(index).padStart(16, "0")}-${index}`,
	);
	const slots = ids
		.map((id) => `<spira-slot id="${id}">wait</spira-slot>`)
		.join("");
	const templates = ids
		.map((id) => `<template data-spira-slot="${id}">ready-${id}</template>`)
		.join("");
	const root = document.createElement("div");
	root.innerHTML = `${slots}${templates}`;
	let slotScans = 0;
	const originalQuerySelectorAll = root.querySelectorAll.bind(root);
	root.querySelectorAll = ((selector?: string) => {
		if (selector === "spira-slot") {
			slotScans++;
		}
		return originalQuerySelectorAll(selector as string);
	}) as unknown as typeof root.querySelectorAll;
	installSlotMover(root);
	for (const id of ids) {
		expect(root.querySelector(`spira-slot[id="${id}"]`)?.textContent).toBe(
			`ready-${id}`,
		);
	}
	expect(slotScans).toBeLessThanOrEqual(3);
	expect(root.querySelector("template[data-spira-slot]")).toBeNull();
});

test("leave a detached fallback slot unwritten", async () => {
	const root = document.createElement("div");
	root.innerHTML = `<spira-slot id="${parent}"><spira-slot id="${child}">old</spira-slot></spira-slot><template data-spira-slot="${parent}">fresh</template><template data-spira-slot="${child}">rewritten</template>`;
	const detachedChild = root.querySelector(`spira-slot[id="${child}"]`);
	installSlotMover(root);
	await vi.waitFor(() => {
		expect(root.querySelector(`spira-slot[id="${parent}"]`)?.textContent).toBe(
			"fresh",
		);
		expect(
			root.querySelector(`template[data-spira-slot="${parent}"]`),
		).toBeNull();
	});
	expect(detachedChild?.textContent).toBe("old");
	expect(
		root.querySelector(`template[data-spira-slot="${child}"]`),
	).not.toBeNull();
});

test("install a parent-first pair in one pass", () => {
	const root = document.createElement("div");
	root.innerHTML = `<spira-slot id="${parent}">wait</spira-slot><template data-spira-slot="${parent}"><spira-slot id="${child}">pending</spira-slot></template><template data-spira-slot="${child}">done</template>`;
	let slotScans = 0;
	const originalQuerySelectorAll = root.querySelectorAll.bind(root);
	root.querySelectorAll = ((selector?: string) => {
		if (selector === "spira-slot") {
			slotScans++;
		}
		return originalQuerySelectorAll(selector as string);
	}) as unknown as typeof root.querySelectorAll;
	installSlotMover(root);
	expect(root.querySelector(`spira-slot[id="${child}"]`)?.textContent).toBe(
		"done",
	);
	expect(root.querySelector("template[data-spira-slot]")).toBeNull();
	expect(slotScans).toBe(2);
});
