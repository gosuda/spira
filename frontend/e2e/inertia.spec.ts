import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
	test as base,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";

function seedOrders(user: string) {
	using db = new DatabaseSync(`${process.env.SPIRA_E2E_DIR}/shop.db`, {
		timeout: 5000,
	});
	db.exec("BEGIN IMMEDIATE");
	const shopper = db
		.prepare("INSERT INTO users (name, password_hash) VALUES (?, ?)")
		.run(
			user,
			"$argon2id$v=19$m=19456,t=2,p=1$lxlPLBFBl1LwECtmNo0Dzg$Nt/Q3vOpxlAtN38IoEEKbh5kklMmpUbYpRT3reDeKdc",
		);
	const mug = db
		.prepare(
			`INSERT INTO products (name, price, stock, created_at)
			 VALUES ('Mug', 750, 20, '2026-01-01 10:00:00')`,
		)
		.run();
	const order = db.prepare(
		`INSERT INTO orders (user_id, status, total, created_at)
		 VALUES (?, 'open', 750, '2026-01-02 10:00:00')`,
	);
	const line = db.prepare(
		`INSERT INTO order_lines (order_id, product_id, quantity, unit_price)
		 VALUES (?, ?, 1, 750)`,
	);
	let newest = 0;
	for (let i = 0; i < 11; i++) {
		newest = Number(order.run(shopper.lastInsertRowid).lastInsertRowid);
		line.run(newest, mug.lastInsertRowid);
	}
	db.exec("COMMIT");
	return newest;
}

const test = base.extend<{ newest: number }>({
	newest: [
		async ({ page }, use) => {
			const user = randomUUID();
			const newest = seedOrders(user);
			await page.goto("/account/login");
			await page.getByLabel("User").fill(user);
			await page.getByLabel("Password").fill("order history fixture");
			await page.getByRole("button", { name: "Sign in" }).click();
			await expect(page).toHaveURL("/account");
			await use(newest);
		},
		{ auto: true },
	],
});

test("first visit renders history and fetches totals separately", async ({
	page,
}) => {
	const [totals] = await Promise.all([
		page.waitForResponse(
			(response) =>
				response.request().headers()["x-inertia-partial-data"] === "totals",
		),
		page.goto("/history"),
	]);
	expect(totals.request().headers()["x-inertia-partial-component"]).toBe(
		"History/Index",
	);
	expect(await totals.json()).toMatchObject({
		props: { totals: { count: 11, amount: "$82.50" } },
	});
	await expect(
		page.getByRole("heading", { name: "Order history" }),
	).toBeVisible();
	await expect(page.locator("#totals")).toHaveText("11 orders · $82.50");
});

test("scrolling appends the next page without replacing earlier orders", async ({
	page,
	newest,
}) => {
	await page.setViewportSize({ width: 800, height: 360 });
	await page.goto("/history");
	const links = page.getByRole("link", { name: /^Order #/ });
	const names = Array.from({ length: 11 }, (_, i) => `Order #${newest - i}`);
	await expect(links).toHaveText(names.slice(0, 10));
	const [next] = await Promise.all([
		page.waitForResponse(
			(response) =>
				response.request().headers()["x-inertia-partial-data"] === "orders",
		),
		page.keyboard.press("End"),
	]);
	expect(
		next.request().headers()["x-inertia-infinite-scroll-merge-intent"],
	).toBe("append");
	await expect(links).toHaveText(names);
});

test("note validation on blur and after a 303 keeps the typed text", async ({
	page,
	newest,
}) => {
	const order = `/history/${newest}`;
	const message = "Enter a note of 3 to 500 characters.";
	await page.goto(order);
	const note = page.getByLabel("Order note");
	const error = page.getByRole("alert");
	await note.fill("xx");
	const [validation] = await Promise.all([
		page.waitForResponse(`${order}/note`),
		note.press("Tab"),
	]);
	expect(validation.request().headers().precognition).toBe("true");
	expect(validation.status()).toBe(422);
	await expect(error).toHaveText(message);
	const [redirect, returned] = await Promise.all([
		page.waitForResponse(`${order}/note`),
		page.waitForResponse(order),
		page.getByRole("button", { name: "Save note" }).click(),
	]);
	expect(redirect.status()).toBe(303);
	expect(returned.request().redirectedFrom()?.url()).toBe(redirect.url());
	expect(await returned.json()).toMatchObject({
		props: { errors: { note: message } },
	});
	await expect(note).toBeFocused();
	await expect(note).toHaveValue("xx");
	await expect(error).toHaveText(message);
});

test("cancel flashes a notice once, not on history restoration", async ({
	page,
	newest,
}) => {
	const order = `/history/${newest}`;
	await page.goto(order);
	await page.getByRole("button", { name: "Cancel order" }).click();
	const notice = page.getByText("Order cancelled.", { exact: true });
	await expect(notice).toBeVisible();
	await page.getByRole("link", { name: "All orders" }).click();
	await expect(page).toHaveURL("/history");
	await page.goBack();
	await expect(page).toHaveURL(order);
	await expect(
		page.getByRole("heading", { name: `Order #${newest}` }),
	).toBeVisible();
	await expect(notice).toHaveCount(0);
});

async function expectDocumentMove(
	page: Page,
	link: Locator,
	source: string,
	target = source,
) {
	const [move, document] = await Promise.all([
		page.waitForResponse(source),
		page.waitForResponse(
			(response) =>
				response.request().isNavigationRequest() &&
				new URL(response.url()).pathname === target,
		),
		link.click(),
	]);
	expect(move.status()).toBe(409);
	expect(move.request().headers()["x-inertia"]).toBe("true");
	expect(move.headers()["x-inertia-location"]).toBe(target);
	expect(document.status()).toBe(200);
	await expect(page).toHaveURL(target);
}

test("a stale asset version forces a fresh document on the next link", async ({
	page,
	newest,
}) => {
	await page.goto("/history");
	const order = `/history/${newest}`;
	await page.route(
		order,
		(route) =>
			route.continue({
				headers: { ...route.request().headers(), "x-inertia-version": "stale" },
			}),
		{ times: 1 },
	);
	const name = `Order #${newest}`;
	await expectDocumentMove(page, page.getByRole("link", { name }), order);
	await expect(page.getByRole("heading", { name })).toBeVisible();
});

test("the catalog move leaves Inertia for the htmx document without an error modal", async ({
	page,
}) => {
	await page.goto("/history");
	const link = page.getByRole("link", { name: "Browse catalog" });
	let openedFrame = false;
	page.once("frameattached", () => {
		openedFrame = true;
	});
	await expectDocumentMove(page, link, "/history/catalog", "/catalog");
	await expect(page.getByRole("heading", { name: "Catalog" })).toBeVisible();
	await expect(page.locator('form[hx-get="/catalog/search"]')).toBeVisible();
	expect(openedFrame).toBe(false);
});

test("a missing order renders the 404 page with the public fault message", async ({
	page,
	newest,
}) => {
	const response = await page.goto(`/history/${newest + 1}`);
	expect(response?.status()).toBe(404);
	await expect(page.getByRole("heading", { name: /404/ })).toBeVisible();
	await expect(page.getByRole("alert")).toHaveText("The order was not found.");
});
