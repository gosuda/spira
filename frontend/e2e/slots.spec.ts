import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

const fixtureTimeout = 15_000;

function fixturePath(name: string): string {
	const directory = process.env.SPIRA_E2E_DIR;
	if (!directory) {
		throw new Error(
			"Run just e2e to build the slot fixtures in a private directory",
		);
	}
	return join(directory, "slot-fixtures", `${name}.html`);
}

async function loadFixture(page: Page, name: string): Promise<void> {
	const html = await readFile(fixturePath(name), "utf8");
	await page.setContent(html, { timeout: fixtureTimeout });
}

interface SlotEntry {
	id: string | null;
	parentTag: string;
	text: string;
}

interface TemplateEntry {
	id: string | null;
	text: string;
	ids: string[];
	textarea: { id: string; text: string } | null;
}

interface SlotSnapshot {
	slots: SlotEntry[];
	templates: TemplateEntry[];
}

async function slotSnapshot(page: Page): Promise<SlotSnapshot> {
	return page.evaluate(() => ({
		slots: Array.from(document.querySelectorAll("spira-slot")).map((slot) => ({
			id: slot.getAttribute("id"),
			parentTag: slot.parentElement?.tagName ?? "",
			text: slot.textContent ?? "",
		})),
		templates: Array.from(
			document.querySelectorAll<HTMLTemplateElement>(
				"template[data-spira-slot]",
			),
		).map((template) => {
			const textarea = template.content.querySelector("textarea");
			return {
				id: template.getAttribute("data-spira-slot"),
				text: template.content.textContent ?? "",
				ids: Array.from(template.content.querySelectorAll("[id]")).map(
					(element) => element.id,
				),
				textarea:
					textarea === null
						? null
						: { id: textarea.id, text: textarea.textContent ?? "" },
			};
		}),
	}));
}

const slotCases = [
	{
		fixture: "root",
		label: "root",
		slot: "body > spira-slot",
		parentTag: "BODY",
		fallback: "root waiting",
		readyId: "root-ready",
		readyText: "root ready",
	},
	{
		fixture: "div",
		label: "div",
		slot: "#div-case > spira-slot",
		parentTag: "DIV",
		fallback: "div waiting",
		readyId: "div-ready",
		readyText: "div ready",
	},
	{
		fixture: "table-cell",
		label: "table cell",
		slot: "td > spira-slot",
		parentTag: "TD",
		fallback: "cell waiting",
		readyId: "cell-ready",
		readyText: "cell ready",
	},
] as const;

for (const slotCase of slotCases) {
	test(`${slotCase.label} slot parsed by Chromium is reachable and matched by its template`, {
		timeout: 30_000,
	}, async ({ page }) => {
		await loadFixture(page, slotCase.fixture);
		const snapshot = await slotSnapshot(page);
		expect(snapshot.slots).toHaveLength(1);
		expect(snapshot.templates).toHaveLength(1);
		const slot = snapshot.slots[0];
		const template = snapshot.templates[0];
		if (slot === undefined || template === undefined) {
			throw new Error("slot snapshot lost its only slot or template");
		}
		expect(slot.id).not.toBeNull();
		expect(slot.id).toBe(template.id);
		expect(slot.parentTag).toBe(slotCase.parentTag);
		expect(slot.text).toBe(slotCase.fallback);
		expect(template.text).toBe(slotCase.readyText);
		expect(template.ids).toEqual([slotCase.readyId]);
		await expect(page.locator(slotCase.slot), {
			timeout: fixtureTimeout,
		}).toHaveText(slotCase.fallback);
	});
}

test("ordinary text in raw-text elements stays text and yields no slot", {
	timeout: 30_000,
}, async ({ page }) => {
	await loadFixture(page, "text");
	await expect(page, { timeout: fixtureTimeout }).toHaveTitle(
		"ordinary title text",
	);
	await expect(page.locator("#plain-textarea"), {
		timeout: fixtureTimeout,
	}).toHaveValue("ordinary textarea text");
	const snapshot = await page.evaluate(() => ({
		slots: document.querySelectorAll("spira-slot").length,
		templates: document.querySelectorAll("template[data-spira-slot]").length,
		rawText: ["title", "style", "script", "textarea"].map((tag) => {
			const element = document.querySelector(tag);
			return {
				tag,
				text: element?.textContent ?? null,
				childElements: element?.childElementCount ?? null,
			};
		}),
	}));
	expect(snapshot).toEqual({
		slots: 0,
		templates: 0,
		rawText: [
			{ tag: "title", text: "ordinary title text", childElements: 0 },
			{ tag: "style", text: "body { margin: 0; }", childElements: 0 },
			{
				tag: "script",
				text: "var ordinaryScriptText = 1;",
				childElements: 0,
			},
			{
				tag: "textarea",
				text: "ordinary textarea text",
				childElements: 0,
			},
		],
	});
});

test("whole deferred textarea resolves into its matching template as a real textarea", {
	timeout: 30_000,
}, async ({ page }) => {
	await loadFixture(page, "textarea");
	const snapshot = await slotSnapshot(page);
	expect(snapshot.slots).toHaveLength(1);
	expect(snapshot.templates).toHaveLength(1);
	const slot = snapshot.slots[0];
	const template = snapshot.templates[0];
	if (slot === undefined || template === undefined) {
		throw new Error("slot snapshot lost its only slot or template");
	}
	expect(slot.id).not.toBeNull();
	expect(slot.id).toBe(template.id);
	expect(slot.parentTag).toBe("FORM");
	expect(slot.text).toBe("textarea waiting");
	expect(template.textarea).toEqual({
		id: "deferred-textarea",
		text: "deferred textarea ready",
	});
	expect(template.ids).toEqual(["deferred-textarea"]);
	await expect(page.locator("#textarea-case > spira-slot"), {
		timeout: fixtureTimeout,
	}).toHaveText("textarea waiting");
});
