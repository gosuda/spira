import { expect, test } from "@playwright/test";

test("a wasm island receives the exact boundary integer as its props text", async ({
	page,
}) => {
	await page.goto("/catalog");
	const island = page.locator(
		'spira-island[entry="example/shop/catalog/islands/ticker.wasm"]',
	);
	await island.scrollIntoViewIfNeeded();
	await expect(island).toHaveText("ticks:9007199254740993", {
		timeout: 30_000,
	});
});
