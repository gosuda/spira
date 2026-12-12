import { createInertiaApp, type ResolvedComponent } from "@inertiajs/svelte";
import "./inertia.css";

const modules =
	import.meta.env.MODE === "test"
		? import.meta.glob<ResolvedComponent>("../test/fixtures/pages/**/*.svelte")
		: import.meta.glob<ResolvedComponent>("../../example/**/pages/**/*.svelte");

const pages = new Map<string, () => Promise<ResolvedComponent>>();
for (const [path, load] of Object.entries(modules)) {
	const [, feature, name] = /\/([^/]+)\/pages\/(.+)\.svelte$/.exec(path) ?? [];
	if (!feature || !name) {
		throw new Error(`Invalid Inertia page path: ${path}`);
	}
	const key = `${feature.charAt(0).toUpperCase()}${feature.slice(1)}/${name}`;
	if (pages.has(key)) {
		throw new Error(`Duplicate Inertia page: ${key}`);
	}
	pages.set(key, load);
}

const scripts = document.querySelectorAll(
	'script[data-page][type="application/json"]',
);
if (scripts.length !== 1) {
	throw new Error(`Expected 1 Inertia page script, found ${scripts.length}`);
}
const id = scripts[0]?.getAttribute("data-page");
if (!id) {
	throw new Error("Missing Inertia page script data-page attribute");
}

await createInertiaApp({
	id,
	resolve(name) {
		const load = pages.get(name);
		if (!load) {
			throw new Error(`Unknown Inertia page: ${name}`);
		}
		return load();
	},
	progress: { includeCSS: false },
});
