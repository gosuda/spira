# Browser lifecycle and generated API contracts

Proposal for [Spira stability work](https://github.com/gosuda/spira/issues/84) at [5cb77df](https://github.com/gosuda/spira/commit/5cb77df4accd3ae4feb9916ba9ce61b59d28b120). This plan covers 16 checks across 7 issues. P1 identifies the first repairs to reproduce. P2 covers follow-up changes and contract decisions.

Keep the rendered fallback until a usable component has taken ownership. Check that each slot can be found and that each documented input produces the same value in a handler or typed tool.

Use the same fixtures against the workspace and the generated application. Validate the HTML tree before the JavaScript runs. Test delayed attachment, same-turn removal and remount explicitly. Compare schemas with real request handling.

## Evidence so far

A Node fixture exercised both TypeScript copies. At 256 siblings each implementation returned 65,536 slot entries. Child-first placement left pending templates. A libxml2 fixture parsed four text contexts without a slot element. Browser delivery, timing and compiled WASM remain unverified.

## Island mounts and disposal

### P1 · [#67](https://github.com/gosuda/spira/issues/67) Preserve WASM island identity, integer props and startup failures

Check host IDs against the document, carry the original validated JSON text through the WASM handoff and observe asynchronous startup rejection without waiting for a long-lived program to exit.

- [Allocate a genuinely free host ID](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/adapters/wasm.ts#L90-L101). Preoccupy the next two IDs and mount the real ticker. Only the new host should change. Move it and verify a single Go start. A unique explicit ID must survive unchanged.
- [Preserve exact JSON number text on the Go boundary](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/island.ts#L61-L74). Verify exact ticker inputs at the safe-integer boundary, `9007199254740993` and the int64 limits. Also retain object-only validation. Compare the received text or decoded integer without converting it to a JavaScript number.
- [Observe asynchronous startup failure without waiting for program exit](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/island.ts#L183-L205). Use a rejected start, an invalid handle, a rejected loader and a long-running success. Require one entry-specific diagnostic and no unhandled rejection on failure. A late rejection must not replace a newer mount or erase rendered output.

### P1 · [#68](https://github.com/gosuda/spira/issues/68) Preserve island fallback and cleanup across mount boundaries

Default only a missing props attribute. Keep an invalid element’s fallback intact. If the element disconnects during the mount, reconcile its final connection state before retaining the disposer.

- [Distinguish missing props from an empty attribute](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/island.ts#L61-L74). Add an explicit empty case to `wire/corpus.jsonl` and both readers. Check missing, empty, whitespace, `{}` and a non-object. For rejected values require zero loads, original children and one error.
- [Reconcile disconnection while the adapter is mounting](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/island.ts#L117-L142). Make an adapter remove its host while mounting. Require exactly one disposal after a microtask. A move that reconnects in the same turn must keep the mount. A stale loader must never take over a later connection.

## Streaming and page state

### P2 · [#90](https://github.com/gosuda/spira/issues/90) Make deferred view slots reachable and schedule ready children promptly

Reject placeholders inside textarea, title, script and style elements. When parent A flushes child C, make C eligible to run while sibling B is still waiting. Keep the concurrency limit at eight.

- [Refuse slot placements that parse as plain text](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/view/render.lgo#L407-L426). Exercise direct children, mixed case, a group and a fallback in each context. Preflight must return an error without invoking the resolver. Ordinary text, a whole deferred textarea, and existing root, div and table-cell cases must still work. Check the parsed result in Chromium.
- [Allow a published child to start while another branch waits](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/view/render.lgo#L192-L236). Hold B on a latch. Observe A flush and C start before releasing B. Measure peak active resolvers and require at most eight. Repeat with cancellation and a failed template write. Require the existing suppression of failed descendants and joined errors.

### P2 · [#89](https://github.com/gosuda/spira/issues/89) Resolve pending slot templates without repeated full scans

Observe before the first move or revisit newly resolvable child templates until no progress is possible. Index exact slot IDs per batch and invalidate detached targets.

- [Handle an already present child template before its parent](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/slots.ts#L1-L29). Install on existing two- and three-level fragments in both orders. Require all matches to resolve without another application mutation. A true orphan stays until its target arrives. Stop when no match exists.
- [Index visible slots once per batch](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/src/slots.ts#L2-L21). At 128 and 256 flat siblings, assert correct placement, one initial slot scan and work proportional to the number of elements. Keep the exact-ID and unknown-template tests. Replace a fallback containing its own slot and ensure no later update writes into the detached subtree.

### P2 · [#79](https://github.com/gosuda/spira/issues/79) Keep Inertia flash data until a body-bearing visit consumes it

Treat HEAD as a metadata visit. Leave flash data, validation errors and pending history instructions for the next response that can carry the page body.

- [Preserve pending state across HEAD](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/internal/inertia/protocol/page.lgo#L196-L231). Use a TLS test server and a cookie jar. Set flash, validation errors and a history flag through a redirect. Issue HEAD, GET and GET. HEAD must leave pending carry untouched, the first GET must display and expire it, and the second GET must have none. Repeat for the JSON page response.

## Request and schema agreement

### P2 · [#69](https://github.com/gosuda/spira/issues/69) Make route schemas and OpenAPI agree with request binding

Retain a bound JSON body even on a wrapper tagged `json:"-"`. Agree on optional absence, share scalar classification between root and field schemas and keep the first operation on an exact tie.

- [Keep a bound body even when the wrapper is hidden from JSON](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/web/bind.lgo#L54-L57). POST a valid body through this route and compare the handler value with the route and OpenAPI schemas. A truly hidden unbound field must stay absent. Keep the hidden-header case.
- [Give optional bodies one absence rule](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/web/bind.lgo#L427-L440). Use a `string?` JSON body. No bytes must mean absent, a valid string must bind, and malformed input must fail. Empty required and oversized bodies must still fail. Compare `requestBody.required` with each declaration.
- [Classify top-level and nested leaves consistently](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/schema/schema.lgo#L51-L62). Compare a named string, integer, float, boolean and `time.Time` as roots and as fields. Keep the documented rejection for an unsupported map.
- [Keep the first operation when specificity ties](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/openapi/openapi.lgo#L94-L128). Register `GET a.example/items` and `GET b.example/items` with distinct summaries and reverse the registration order. In each run the first summary should win. Retain host-over-hostless and narrower-wildcard precedence.

### P2 · [#92](https://github.com/gosuda/spira/issues/92) Keep collection schemas and JSON field names consistent across consumers

Describe `[][]byte` as an array of strings and decode each as literal text in tools. Refuse two field declarations sharing a JSON name within one object while preserving the incoming duplicate-key rule.

- [Support documented slices of string-like leaves](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/docs/specs/schema.md#L59-L74). Register a typed tool with byte-string chunks and a separate field of named strings. Compare its schema with the equivalent route schema. Decode `["abc","YQ=="]` and check the literal bytes of both strings. Preserve single byte strings, optional elements and rejection of unsupported map elements.
- [Reject two declarations of the same JSON property within one object](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/schema/schema.lgo#L64-L82). Reject duplicate declarations of the same and different types at the root and in nested records. Keep independently scoped objects, skipped fields, and separate path and query bindings valid. Preserve the documented last-value rule for repeated keys in an incoming tool argument.

## Acceptance

Run the affected LoGOs suites and the browser tests. Include the compiled ticker and a fresh scaffold. When a wire contract changes, update both implementations and the shared corpus in the same repair. Capture the failing assertion on the parent revision and the same assertion passing on the repair. For an extension, agree on the new contract first. Keep [the contribution checks](../../CONTRIBUTE.md) with the changes that implement it.
