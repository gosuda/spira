import { installSlotMover } from "../src/slots";

const parent = "s0123456789abcdef-0";
const child = "s0123456789abcdef-1";
const outer = `<template data-spira-slot="${parent}"><spira-slot id="${child}">pending</spira-slot></template>`;
const inner = `<template data-spira-slot="${child}">ready</template>`;

for (const [order, templates] of [
	["parent first", outer + inner],
	["child first", inner + outer],
] as const) {
	test.runIf(
		order === "parent first" || import.meta.env.MODE === "stabilization",
	)(`resolve existing nested slot templates, ${order}`, async () => {
		const root = document.createElement("div");
		root.innerHTML = `<spira-slot id="${parent}">wait</spira-slot>${templates}`;
		installSlotMover(root);
		await vi.waitFor(() => {
			expect(root.querySelector("spira-slot spira-slot")?.textContent).toBe(
				"ready",
			);
			expect(root.querySelector("template[data-spira-slot]")).toBeNull();
		});
	});
}
