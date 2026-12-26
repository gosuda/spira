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
