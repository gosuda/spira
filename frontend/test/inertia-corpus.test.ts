/// <reference lib="es2024.promise" />

import { once } from "node:events";
import { readFileSync } from "node:fs";
import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import { resolve } from "node:path";
import {
	getInitialPageFromDOM,
	http,
	type Page,
	router,
	type ScrollProp,
	useInfiniteScroll,
	type VisitOptions,
} from "@inertiajs/core";
import type { Window as HappyWindow } from "happy-dom";
import { client as precognition } from "laravel-precognition";
import { fetch as nodeFetch } from "undici";
import * as v from "valibot";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";

declare global {
	interface Window {
		readonly happyDOM: HappyWindow["happyDOM"];
	}
}

const headersSchema = v.record(v.string(), v.string());
const pageIDSchema = v.nullable(v.union([v.number(), v.string()]));
const scrollSchema = v.object({
	pageName: v.string(),
	previousPage: pageIDSchema,
	nextPage: pageIDSchema,
	currentPage: pageIDSchema,
	reset: v.boolean(),
});
const pageSchema = v.looseObject({
	component: v.string(),
	props: v.record(v.string(), v.unknown()),
	url: v.string(),
	version: v.string(),
	scrollProps: v.optional(v.record(v.string(), scrollSchema)),
});
const vectorSchema = v.object({
	name: v.pipe(v.string(), v.nonEmpty()),
	source: v.pipe(v.string(), v.nonEmpty()),
	fixture: v.pipe(v.string(), v.nonEmpty()),
	request: v.object({
		method: v.picklist(["GET", "POST", "PUT", "PATCH", "DELETE", "QUERY"]),
		target: v.pipe(v.string(), v.startsWith("/")),
		headers: headersSchema,
		cookies: headersSchema,
	}),
	response: v.object({
		status: v.number(),
		headers: headersSchema,
		absent: v.array(v.string()),
		page: v.optional(pageSchema),
		body: v.optional(v.string()),
	}),
	client: v.picklist(["render", "visit", "location", "exception", "validate"]),
});

type Vector = v.InferOutput<typeof vectorSchema>;
type RecordedRequest = Pick<IncomingMessage, "method" | "url" | "headers">;

const corpus = readFileSync(
	resolve(__dirname, "../../wire/inertia.jsonl"),
	"utf8",
)
	.trimEnd()
	.split("\n")
	.map((line) => v.parse(vectorSchema, JSON.parse(line)));
const corpusHeaders = { "x-spira-corpus": "inertia" };
const bootstrapPath = "/__inertia_corpus_bootstrap";
const assetVersion = "X-Inertia-Version";
const partialComponent = "X-Inertia-Partial-Component";
const partialData = "X-Inertia-Partial-Data";
const onceHeader = "X-Inertia-Except-Once-Props";
const scrollIntent = "X-Inertia-Infinite-Scroll-Merge-Intent";
const deferredData = corpus.filter(
	({ fixture, request }) =>
		fixture === "user-edit-deferred" && request.headers[partialData],
);
const oncePage = corpus.find(({ name }) => name === "once-loads")?.response
	.page;

let origin: string;
let reply: (request: IncomingMessage, response: ServerResponse) => void;
const server = createServer((request, response) => {
	request.resume();
	if (request.headers["x-spira-corpus"] !== corpusHeaders["x-spira-corpus"]) {
		response.writeHead(404).end();
		return;
	}
	reply(request, response);
});
const pages: Page[] = [];

beforeAll(async () => {
	reply = (_, response) => response.writeHead(404).end();
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("Expected a loopback TCP listener");
	origin = `http://127.0.0.1:${address.port}`;
	window.happyDOM.setURL(`${origin}${bootstrapPath}`);
	const removeHeader = http.onRequest((config) => ({
		...config,
		headers: { ...config.headers, ...corpusHeaders },
	}));
	const booted = Promise.withResolvers<void>();
	router.init({
		initialPage: {
			component: "Bootstrap",
			props: { errors: {} },
			url: bootstrapPath,
			version: "",
			flash: {},
			rescuedProps: [],
			rememberedState: {},
		},
		resolveComponent: (name) => name,
		swapComponent: async ({ page }) => {
			pages.push(page);
			booted.resolve();
		},
	});
	await booted.promise;
	return removeHeader;
});

afterEach(() => {
	router.cancelAll();
	router.flushAll();
});

afterAll(async () => {
	server.close();
	server.closeIdleConnections();
	await once(server, "close");
});

function writeVector(
	response: ServerResponse,
	{ status, headers, body, page }: Vector["response"],
) {
	response.writeHead(status, headers).end(page ? JSON.stringify(page) : body);
}

function serveVisit(vector: Vector, observed: RecordedRequest[]) {
	const { request, response } = vector;
	const target =
		response.headers["X-Inertia-Redirect"] ?? response.headers.Location;
	const follow = target ? new URL(target, origin) : undefined;
	const cached = request.headers[onceHeader] ? oncePage : undefined;
	return (incoming: IncomingMessage, outgoing: ServerResponse) => {
		if (incoming.url === bootstrapPath) {
			outgoing
				.writeHead(200, {
					"Content-Type": "application/json",
					"X-Inertia": "true",
				})
				.end(
					JSON.stringify({
						component:
							request.headers[partialComponent] ??
							cached?.component ??
							"Bootstrap",
						props: cached?.props ?? { errors: {} },
						url: bootstrapPath,
						version: request.headers[assetVersion] ?? "",
						onceProps: cached?.onceProps,
					}),
				);
			return;
		}
		observed.push(incoming);
		const group = response.page?.deferredProps
			? deferredData.find(
					({ request: groupRequest }) =>
						groupRequest.target === incoming.url &&
						groupRequest.headers[partialData] ===
							incoming.headers[partialData.toLowerCase()],
				)
			: undefined;
		if (group) {
			writeVector(outgoing, group.response);
		} else if (incoming.url === request.target) {
			writeVector(outgoing, response);
		} else if (follow && incoming.url === follow.pathname + follow.search) {
			outgoing
				.writeHead(200, {
					"Content-Type": "application/json",
					"X-Inertia": "true",
				})
				.end(
					JSON.stringify({
						component: "FollowUp",
						props: { errors: {} },
						url: incoming.url,
						version: "",
					}),
				);
		} else {
			outgoing.writeHead(404).end();
		}
	};
}

function matchesRequest(
	actual: RecordedRequest | undefined,
	expected: Vector["request"],
) {
	expect(actual?.method).toBe(expected.method);
	expect(actual?.url).toBe(expected.target);
	for (const [name, value] of Object.entries(expected.headers)) {
		expect(actual?.headers[name.toLowerCase()], name).toBe(value);
	}
	expect(actual?.headers["x-inertia-version"]).toBe(
		expected.headers[assetVersion],
	);
}

function visitOptions(request: Vector["request"]): VisitOptions {
	const headers = request.headers;
	const list = (name: string) => headers[name]?.split(",") ?? [];
	const reset = list("X-Inertia-Reset");
	const intent = headers[scrollIntent];
	return {
		only: list(partialData).filter((prop) => !reset.includes(prop)),
		except: list("X-Inertia-Partial-Except"),
		reset,
		errorBag: headers["X-Inertia-Error-Bag"] ?? "",
		headers: intent ? { [scrollIntent]: intent } : {},
		preserveScroll: true,
		preserveState: true,
		showProgress: false,
	};
}

const methods = {
	GET: "get",
	POST: "post",
	PUT: "put",
	PATCH: "patch",
	DELETE: "delete",
	QUERY: "query",
} as const;

async function checkHTML(vector: Vector) {
	const response = await nodeFetch(`${origin}${vector.request.target}`, {
		headers: { ...vector.request.headers, ...corpusHeaders },
	});
	expect(response.status).toBe(200);
	const html = await response.text();
	document.body.innerHTML = html.slice(
		html.indexOf("<body>") + "<body>".length,
		html.lastIndexOf("</body>"),
	);
	try {
		const script = document.querySelector(
			'script[data-page="app"][type="application/json"]',
		);
		const mount = document.getElementById("app");
		expect(mount).not.toBeNull();
		expect(script?.nextElementSibling).toBe(mount);
		expect(script?.textContent).not.toContain("<");
		const page = v.parse(pageSchema, getInitialPageFromDOM("app"));
		expect(page).toEqual(JSON.parse(script?.textContent ?? ""));
		expect(page.url).toBe(vector.request.target);
	} finally {
		document.body.replaceChildren();
	}
}

async function checkPrecognition({ request, response }: Vector) {
	const only = request.headers["Precognition-Validate-Only"]?.split(",") ?? [];
	const success = vi.fn();
	const invalid = vi.fn();
	await precognition.post(
		`${origin}${request.target}`,
		{},
		{
			headers: corpusHeaders,
			only,
			onPrecognitionSuccess: success,
			onValidationError: (result) => {
				invalid(result.data);
				return result;
			},
		},
	);
	if (response.status === 204) {
		expect(success).toHaveBeenCalledOnce();
		expect(invalid).not.toHaveBeenCalled();
	} else {
		expect(invalid).toHaveBeenCalledExactlyOnceWith(
			JSON.parse(response.body ?? ""),
		);
		expect(success).not.toHaveBeenCalled();
	}
}

// Happy DOM resets the socket on non-GET 303 redirects. Core XHR covers protocol redirects.
async function checkHTTPSeeOther(
	{ request, response }: Vector,
	observed: RecordedRequest[],
) {
	const redirect = await nodeFetch(new URL(request.target, origin), {
		method: request.method,
		headers: { ...request.headers, ...corpusHeaders },
	});
	expect(await redirect.json()).toMatchObject({ component: "FollowUp" });
	expect(observed[1]?.method).toBe("GET");
	expect(observed[1]?.url).toBe(response.headers.Location);
	expect(observed[1]?.headers["x-inertia"]).toBe("true");
}

async function checkRedirect(
	{ request, response }: Vector,
	observed: RecordedRequest[],
) {
	const target =
		response.headers["X-Inertia-Redirect"] ?? response.headers.Location;
	if (!target) throw new Error("No redirect target in corpus expectation");
	const destination = new URL(target, origin);
	const visitURL = new URL(request.target, origin);
	const prefetch = request.headers.Purpose === "prefetch";
	const finished = Promise.withResolvers<void>();
	const stop = router.on("finish", ({ detail: { visit } }) => {
		if (
			!prefetch &&
			(visit.url.href === destination.href || !visit.interrupted)
		)
			finished.resolve();
	});
	try {
		const options: VisitOptions = {
			...visitOptions(request),
			onNetworkError: finished.reject,
			onHttpException(result) {
				finished.reject(
					new Error(`Redirect answered with exception ${result.status}`),
				);
				return false;
			},
		};
		if (prefetch)
			router.prefetch(visitURL, {
				...options,
				onPrefetched: () => finished.resolve(),
			});
		else
			router.visit(visitURL, { ...options, method: methods[request.method] });
		await finished.promise;
		expect(observed[1]?.method).toBe("GET");
		expect(observed[1]?.url).toBe(destination.pathname + destination.search);
		expect(observed[1]?.headers["x-inertia"]).toBe("true");
		if (!prefetch) {
			expect(pages[0]?.component).toBe("FollowUp");
			expect(window.location.hash).toBe(destination.hash);
		}
	} finally {
		stop();
	}
}

async function checkVisit({ request, response, client }: Vector) {
	const finished = Promise.withResolvers<void>();
	const exceptions: number[] = [];
	const remove = router.on("httpException", (event) => {
		exceptions.push(event.detail.response.status);
		return client === "render";
	});
	const assign =
		client === "location"
			? vi.spyOn(window.location, "href", "set").mockImplementation(() => {})
			: undefined;
	try {
		router.visit(request.target, {
			...visitOptions(request),
			method: methods[request.method],
			onFinish: () => finished.resolve(),
			onNetworkError: finished.reject,
		});
		await finished.promise;
		expect(exceptions).toEqual(
			client === "exception" || (response.status >= 400 && client === "render")
				? [response.status]
				: [],
		);
		if (client === "location") {
			const location = response.headers["X-Inertia-Location"];
			if (!location)
				throw new Error("No location target in corpus expectation");
			expect(assign).toHaveBeenCalledExactlyOnceWith(
				new URL(location, origin).href,
			);
		}
		if (client === "render") {
			const expected = response.page;
			if (!expected) throw new Error("No page in corpus expectation");
			const cached = request.headers[onceHeader] ? oncePage?.props : undefined;
			const props = { ...cached, ...expected.props };
			expect(pages[0]).toMatchObject({ ...expected, props });
			expect(pages[0]?.props).toEqual(props);
		} else {
			expect(pages).toEqual([]);
		}
	} finally {
		remove();
		assign?.mockRestore();
	}
}

async function loadPage(target: string): Promise<void> {
	const finished = Promise.withResolvers<void>();
	router.get(
		target,
		{},
		{
			onSuccess: () => {
				finished.resolve();
			},
			onNetworkError: finished.reject,
			preserveScroll: true,
		},
	);
	await finished.promise;
}

test.each(corpus)("official Inertia client: $name", async (vector) => {
	const { request, response, client } = vector;
	const observed: RecordedRequest[] = [];
	reply = serveVisit(vector, observed);
	if (client === "validate") {
		await checkPrecognition(vector);
	} else if (
		client === "visit" &&
		request.method !== "GET" &&
		response.headers.Location
	) {
		await checkHTTPSeeOther(vector, observed);
	} else if (!request.headers["X-Inertia"]) {
		await checkHTML(vector);
	} else {
		await loadPage(bootstrapPath);
		pages.length = 0;
		if (client === "visit") await checkRedirect(vector, observed);
		else await checkVisit(vector);
	}
	matchesRequest(observed[0], request);
	if (response.page?.deferredProps) {
		await window.happyDOM.waitUntilComplete();
		const groups = observed.slice(1);
		expect(
			groups.map(({ headers }) => headers[partialData.toLowerCase()]),
		).toEqual(
			expect.arrayContaining(
				deferredData.map(({ request: group }) => group.headers[partialData]),
			),
		);
		expect(groups).toHaveLength(deferredData.length);
		for (const group of groups)
			expect(group.headers["cache-control"]).toBe("no-cache");
	}
});

function stringPageIDs(vector: Vector) {
	const page = vector.response.page;
	const meta = page?.scrollProps?.users;
	if (!page || !meta) throw new Error(`Missing scroll page in ${vector.name}`);
	const stringID = (id: ScrollProp["currentPage"]) =>
		id === null ? null : String(id);
	return {
		...page,
		scrollProps: {
			users: {
				...meta,
				previousPage: stringID(meta.previousPage),
				nextPage: stringID(meta.nextPage),
				currentPage: stringID(meta.currentPage),
			},
		},
	};
}

test("official Inertia infinite scroll loads and merges pages with string identifiers", async () => {
	const start = corpus.find(
		({ name }) => name === "scroll-reset-replaces-pages",
	);
	const next = corpus.find(({ name }) => name === "scroll-appends-next-page");
	if (!start || !next) throw new Error("Missing infinite scroll vectors");
	const startPage = stringPageIDs(start);
	const nextPage = stringPageIDs(next);
	const observed: RecordedRequest[] = [];
	reply = (incoming, outgoing) => {
		observed.push(incoming);
		writeVector(
			outgoing,
			incoming.url === start.request.target
				? { ...start.response, page: startPage }
				: { ...next.response, page: nextPage },
		);
	};
	await loadPage(start.request.target);
	pages.length = 0;
	const finished = Promise.withResolvers<void>();
	const scroll = useInfiniteScroll({
		getPropName: () => "users",
		inReverseMode: () => false,
		shouldFetchNext: () => true,
		shouldFetchPrevious: () => true,
		shouldPreserveUrl: () => true,
		getTriggerMargin: () => 0,
		getStartElement: () => document.body,
		getEndElement: () => document.body,
		getItemsElement: () => document.body,
		getScrollableParent: () => null,
		onBeforePreviousRequest() {},
		onBeforeNextRequest() {},
		onCompletePreviousRequest() {},
		onCompleteNextRequest({ completed }) {
			if (completed) finished.resolve();
			else finished.reject(new Error("String-page request did not complete"));
		},
	});
	try {
		scroll.dataManager.fetchNext();
		await finished.promise;
		matchesRequest(observed[1], next.request);
		expect(scroll.dataManager.getLastLoadedPage()).toBe(
			nextPage.scrollProps.users.currentPage,
		);
		expect(scroll.dataManager.hasNext()).toBe(false);
		const items = v.object({ data: v.array(v.string()) });
		expect(pages[0]?.props.users).toEqual({
			data: [
				...v.parse(items, startPage.props.users).data,
				...v.parse(items, nextPage.props.users).data,
			],
		});
	} finally {
		scroll.flush();
	}
});
