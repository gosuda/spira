# HTTP, providers and conversation history

Proposal for [Spira stability work](https://github.com/gosuda/spira/issues/84) at [5cb77df](https://github.com/gosuda/spira/commit/5cb77df4accd3ae4feb9916ba9ce61b59d28b120). This plan covers 22 checks across 11 issues. P1 identifies the first repairs to reproduce. P2 covers follow-up changes and contract decisions.

Keep the observed result intact as a request crosses the network, the retry policy and the application. A failed attempt must not turn into a successful stream or an extra message in the next conversation.

Start with a compaction between session reads and interrupted request and response bodies. Exercise the gateway and web server together after testing each in isolation. Settle fault classification before measuring retry counts.

## Evidence so far

With two SQLite connections, one read across compaction returned the old message and its summary together. Trimming through the last marker and using one select both produced the expected post-commit IDs in five schedules. This isolated SQL visibility. Native session decoding and provider behavior still need tests.

## Request and response boundaries

### P1 · [#62](https://github.com/gosuda/spira/issues/62) Preserve upload errors and settle gateway header deadlines once

When a first read supplies both a byte and a fault, retain the fault through the upload. Decide the header deadline once using the recorded completion, even if notification is late.

- [Preserve an error returned with the first byte](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/gateway/gateway.lgo#L318-L345). Send an unknown-length body whose first read returns `(1, io.ErrUnexpectedEOF)`. Require 502 with zero upstream requests. For `(1, io.EOF)` deliver the byte once. For `(0, io.EOF)` preserve failover for an idempotent method and single delivery for POST.
- [Give completion and timeout one decision](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/gateway/gateway.lgo#L379-L408). Pause after recording an on-time header and release the timer before notification. The body must remain readable. Also cover delivery at the deadline, late delivery, a stalled peer and caller cancellation. Ensure that each losing response closes once.

### P1 · [#63](https://github.com/gosuda/spira/issues/63) Preserve final HTTP status and distinguish incomplete streams

Forward informational responses while keeping the final status writable. Once a body has started, make an incomplete stream observable to readers without appending a second response.

- [Forward interim responses without freezing the status](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/web/web.lgo#L418-L437). Through `web.Delegate` on a real test server, send 103, 102 and 201 followed by a body. Capture the interim sequence with `httptrace`, assert 201 on the wire and in the stage, and confirm that another final status is ignored. Repeat with 404 and an upgrade.
- [Make a failed, committed stream visible to the reader](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/web/reply.lgo#L250-L258). Flush a chunk and return an error. Require one diagnostic, no appended problem document and a failed body read over real HTTP. A successful callback must produce clean EOF. Check a failure before commitment still gets a normal problem response.

### P1 · [#64](https://github.com/gosuda/spira/issues/64) Reserve listener ownership and stop advertising failed HTTP/3 runs

Reserve listener ownership before starting each serving loop. Publish HTTP/3 discovery only for the current live UDP worker and withdraw it when that worker exits.

- [Reserve startup before launching any serve loop](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/web/server.lgo#L201-L239). Release two concurrent calls on separate real listeners together. Exactly one succeeds. Serve a request from the rejected listener on another server without rebinding. Repeat for failed validation, stop during startup and successful restart.
- [Withdraw discovery when the UDP worker exits](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/http3/server.lgo#L60-L85). Extend the existing UDP fault test. Verify the header over TLS, close the UDP side, wait for the serving fault, then require HTTPS to remain usable without a new stale advertisement. `Stop` must still report the fault. An old exit must not clear the next run’s header.

### P2 · [#78](https://github.com/gosuda/spira/issues/78) Honor cancellation without a deadline on hijacked WebSockets

Interrupt the affected read or write on context cancellation, even without a deadline. Keep each interruption scoped to the active operation and clear it before reuse.

- [Interrupt a blocked read on cancellation](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/websocket/conn.lgo#L377-L403). Use `ServeHijacked` with `net.Pipe`. Cancel a blocked read while the peer remains silent. Require a bounded return with a cancellation cause. Cover cancellation before entry, a partial frame and an ordinary deadline. Use a separate guard deadline for test cleanup.
- [Interrupt blocked writes without affecting another operation](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/websocket/conn.lgo#L522-L540). Hold the peer’s reads, cancel an active write and also cancel a queued writer. Verify the pre-cancelled operation emits zero bytes. Keep ordinary writes working on a fresh connection and prove a cancelled HTTP/2 stream leaves a sibling usable.

## Attempts, status and retry policy

### P1 · [#71](https://github.com/gosuda/spira/issues/71) Keep circuit breaker counts tied to actual dependency outcomes

Separate failures that happen before a dependency call from actual attempt outcomes. Reconcile a changed window size before appending another sample.

- [Exclude request construction failures from retries and breaker samples](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/client/client.lgo#L64-L81). Use a one-result window and two attempts. A malformed GET must return the request fault, hit the server zero times and leave a subsequent valid GET usable. A real upstream failure must still trip the breaker.
- [Handle a sequential window shrink without growing history forever](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/resilience/breaker.lgo#L93-L108). Shrink after a full and a wrapped window. With a 100% threshold, two new failures must open a size-two circuit. Exercise growth, unchanged size, values below one and old admission tickets. Bound retained results after repeated resizing.

### P2 · [#91](https://github.com/gosuda/spira/issues/91) Preserve HTTP status on partial body reads and handle the largest limit

After a 404 with three bytes and an unexpected EOF, retain status, length and read cause. Use the status for retry decisions. Saturate the extra-byte read at the maximum signed limit.

- [Classify the response even when the error body ends early](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/client/client.lgo#L131-L146). Test text and problem JSON bodies with a controlled transport. Require one request, one close, `StatusError` with status 404 and length 3, an empty problem type and a discoverable read error. Confirm the next successful GET reaches the transport. Keep 408, 429 and 503 eligible for retry. An interrupted 200 stays a read failure.
- [Avoid wrapping the one-byte lookahead](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/client/client.lgo#L39-L44). Set the limit to the maximum and return a small valid object. Require a successful decode. Repeat at maximum minus one and keep the existing exact-fit and one-over-limit tests.

### P1 · [#70](https://github.com/gosuda/spira/issues/70) Keep Anthropic retry waits outside the request timeout

Use the same duration normalization for Chat and Stream. Bound Retry-After by the outer call budget and give the next attempt a new timeout.

- [Normalize the same policy for Chat and Stream](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/anthropic/anthropic.lgo#L80-L103). Run both methods with explicit zero and negative durations against an immediate local success. A short positive timeout must still interrupt a slow initial response. Check that a shorter caller deadline still wins.
- [Give a retry its own attempt budget after Retry-After](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/anthropic/anthropic.lgo#L85-L104). Return 429 and then 200. Make the capped hold exceed the attempt timeout while the parent has time for both. Require exactly two requests and success for both methods. Cancel during the hold and require no second request. Preserve the no-retry rule after the first streamed event.

## Provider output and stored messages

### P1 · [#65](https://github.com/gosuda/spira/issues/65) Validate provider responses before recording a successful attempt

Verify batch length, vector shape and the exact set of embedding indices before returning results in input order. Treat an Ollama error envelope as a failed attempt even on HTTP 200.

- [Validate every embedding against the requested batch](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/openai/openai.lgo#L156-L172). Use two texts with reordered indices `[1,0]` as the passing control. Reject duplicates, missing, extra, out-of-range and ragged vectors. Return a malformed batch followed by a valid one and assert the configured attempt count and final input order.
- [Classify Ollama error envelopes on both endpoints](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/ollama/ollama.lgo#L41-L59). For both endpoints, serve a 200 error envelope followed by a valid response. Confirm the retry and breaker result. Repeat with persistent error envelopes, a non-retryable 400 and an ordinary valid response. Check the recorded byte count for a multibyte error string.

### P1 · [#66](https://github.com/gosuda/spira/issues/66) Stop provider streams at the first terminal error

Hold tool arguments until a completion event confirms the call. Stop both inner and outer iteration on the first decoding failure.

- [Do not release an unfinished tool call on a cut OpenAI stream](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/openai/openai.lgo#L502-L518). Cut `sseToolFragments` after the first argument fragment. Drain the iterator directly. Assert one cut error, zero completed calls and no retry after streaming starts. The full fixture must emit one complete call. Keep the plain-text cutoff case.
- [Stop the Ollama outer loop after a decode error](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/ollama/ollama.lgo#L187-L208). Serve a malformed record followed separately by a valid done record, EOF or a held-open socket. A draining caller must see exactly one fault, no later chunks and prompt closure. Keep the valid done-with-open-body control.

### P1 · [#55](https://github.com/gosuda/spira/issues/55) Keep session history consistent across compaction and tool resumption

Ignore events through the last compaction visible in the selected rows before decoding them. When confirmation outlives a session, restore the pending assistant call before appending its direct result.

- [Read active SQL messages from one logical snapshot](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/session/sql.lgo#L133-L149). Force a compaction between the reads. Accept the complete old view or the complete new view, never their concatenation. Cover two boundaries, an empty summary, later messages, and an unrelated session. Recheck all four dialects.
- [Restore a pending direct call when confirmation outlives its session](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/session/remember.lgo#L58-L99). Pause a direct tool for confirmation, advance the test clock beyond TTL, then resume. Check exactly one matching call followed by its answer in `Active` and the next prompt. Require no extra model request. Repeat without expiry to catch duplicates.

### P2 · [#72](https://github.com/gosuda/spira/issues/72) Keep vector store searches and batch writes consistent

Make a batch replacement one transaction on PostgreSQL. Reject nonfinite or out-of-range thresholds before invoking the embedder in either store.

- [Make Pgvector batches atomic](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/rag/pgvector.lgo#L187-L195). Use a real PostgreSQL fixture that fails on the second mutation. A replaced first row must keep its old text, metadata and vector. Run the same case for delete. Remove the fault and repeat the entire batch successfully.
- [Reject NaN before embedding in both stores](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ai/rag/memory.lgo#L196-L209). Pass NaN, both infinities and finite values outside the range. Require an invalid request and zero embedding calls. Thresholds zero and one must remain valid. Check that `TopK` zero still returns no documents.

## Acceptance

Use local servers and controlled clocks where possible. Assert the wire result, fault chain, attempt count and breaker state separately. For stored rows compare message order, version and transaction outcome. Run the engine matrix from a clean checkout. Capture the failing assertion on the parent revision and the same assertion passing on the repair. For an extension, agree on the new contract first. Keep [the contribution checks](../../CONTRIBUTE.md) with the changes that implement it.
