import { mount } from "../src/adapters/wasm";
import { defineIslands } from "../src/island";

type Run = () => Promise<void>;

function handle(run: Run): { go: { run: Run }; instance: unknown } {
	return { go: { run }, instance: {} };
}

function deferred(): { promise: Promise<void>; reject: (e: Error) => void } {
	const { promise, reject } = Promise.withResolvers<void>();
	return { promise, reject };
}

afterEach(() => {
	document.body.innerHTML = "";
});

test("restores the fallback and logs once when startup rejects", async () => {
	const errors = vi.spyOn(console, "error").mockImplementation(() => {});
	const el = document.createElement("spira-island");
	el.setAttribute("entry", "example/shop/stock/islands/ticker/ticker.wasm");
	el.innerHTML = "<span>fallback</span>";
	document.body.append(el);

	mount(
		el,
		handle(() => Promise.reject(new Error("boom"))),
		{},
		"{}",
	);

	await vi.waitFor(() => {
		expect(errors).toHaveBeenCalledTimes(1);
	});
	expect(String(errors.mock.calls[0]?.[0])).toContain(
		"example/shop/stock/islands/ticker/ticker.wasm",
	);
	expect(el.querySelector("span")).not.toBeNull();
	errors.mockRestore();
});

test("restores the fallback when startup rejects through the custom element", async () => {
	const errors = vi.spyOn(console, "error").mockImplementation(() => {});
	const entry = "example/shop/stock/islands/ticker/rejecting.wasm";
	const start = Promise.withResolvers<void>();
	defineIslands({
		[entry]: () => Promise.resolve({ default: handle(() => start.promise) }),
	});
	const el = document.createElement("spira-island");
	el.setAttribute("entry", entry);
	el.setAttribute("props", "{}");
	el.setAttribute("when", "load");
	el.innerHTML = "<span>fallback</span>";
	document.body.append(el);

	await vi.waitFor(() => {
		expect(el.querySelector("span")).toBeNull();
	});
	start.reject(new Error("boom"));
	await vi.waitFor(() => {
		expect(errors).toHaveBeenCalledTimes(1);
	});
	expect(el.querySelector("span")?.textContent).toBe("fallback");
	errors.mockRestore();
});

test("ignores a rejection from a mount that a newer mount replaced", async () => {
	const errors = vi.spyOn(console, "error").mockImplementation(() => {});
	const el = document.createElement("spira-island");
	el.setAttribute("entry", "example/shop/stock/islands/ticker/ticker.wasm");
	el.innerHTML = "<span>fallback</span>";
	document.body.append(el);

	const older = deferred();
	mount(
		el,
		handle(() => older.promise),
		{},
		"{}",
	);
	const newer = deferred();
	mount(
		el,
		handle(() => newer.promise),
		{},
		"{}",
	);

	older.reject(new Error("late"));
	await Promise.resolve();
	await Promise.resolve();

	expect(errors).not.toHaveBeenCalled();
	expect(el.querySelector("span")).toBeNull();
	errors.mockRestore();
});
