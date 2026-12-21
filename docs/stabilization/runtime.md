# Lifecycle, operations and release checks

Proposal for [Spira stability work](https://github.com/gosuda/spira/issues/84) at [5cb77df](https://github.com/gosuda/spira/commit/5cb77df4accd3ae4feb9916ba9ce61b59d28b120). This plan covers 21 checks across 10 issues. P1 identifies the first repairs to reproduce. P2 covers follow-up changes and contract decisions.

Give each background operation an owner until it finishes. Separate a caller’s deadline from the lifetime of shared work, and keep a repeatable record of the checks that ran on a release candidate.

Start the baseline checks in parallel with the shutdown tests. Use latches to hold an operation in progress. Capture admission, completion and cleanup separately. Test generated applications in empty temporary directories.

## Evidence so far

These are source traces, contract decisions and proposed measurements. The reviewed revision had no tracked workflow file. Missing check metadata does not establish a build failure.

## Worker ownership

### P1 · [#59](https://github.com/gosuda/spira/issues/59) Keep job ownership stable during shutdown and restart

After the first successful start, freeze scheduler registration across restarts. Give each queue run one completion signal shared by all stop callers.

- [Freeze scheduler registration at the first successful start](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/job/scheduler.lgo#L38-L53). Extend the timed-out restart test with registration attempts after both clean and timed-out stops. Both must panic as specified. Release the old job and require the next eligible tick to run exactly once.
- [Make repeated queue stops join the same drain](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/job/queue.lgo#L91-L134). Hold one accepted handler. Start two stops with different deadlines. The short wait must time out, and the long wait must observe actual completion after release. Assert one invocation per accepted item and no new accepts. Keep stop-before-start final.

### P1 · [#61](https://github.com/gosuda/spira/issues/61) Respect cancelled cache waiters and bound retained flight state

Check the waiting caller’s context on both completion paths and before taking over a load. Release cancelled followers even when the leader remains blocked.

- [Check cancellation on every waiter outcome and before re-election](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cache/cache.lgo#L133-L183). Make the result and cancellation ready before the waiter resumes. Repeat with success and an ordinary error. Cancel a would-be leader between restart and admission. It must return its own context error and run no loader. A live follower must still complete.
- [Release cancelled followers without retaining one channel each](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cache/cache.lgo#L151-L168). Hold a load open while successive followers join and cancel. Verify retained per-flight state stays bounded before releasing the loader. One surviving follower must receive the answer. Repeat for a failed leader, a panic and a superseding write.

### P2 · [#77](https://github.com/gosuda/spira/issues/77) Cancel the application run context before rolling back startup

Cancel the run context before rolling back successful starts. Stop them in reverse order using independent, bounded cleanup contexts.

- [Make rollback cancellation match normal shutdown](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/app/app.lgo#L46-L73). Start A and B, fail C, and record the context state at both stops. Each run context must already be done while each stop context remains live. Require B then A, no C stop and both the startup and cleanup causes reachable with `errors.Is`. Keep ordinary parent cancellation and signal shutdown green.

### P2 · [#80](https://github.com/gosuda/spira/issues/80) Bound subscription removal work during shared cancellation

Measure concurrent cancellation before changing the collection. If removal dominates, use direct subscription removal while preserving publish and delivery semantics.

- [Measure mass cancellation alongside active publishing](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/bus/bus.lgo#L23-L65). Run the same subscriber counts and publish schedule on the baseline and candidate. Show raw samples and a steady-state control. All cancelled channels must close, a live reader must keep receiving and dropped-delivery accounting must stay correct.
- [Remove one subscription without compacting the entire list](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/bus/bus.lgo#L39-L65). Run concurrent publish, subscribe and shared cancellation under the race detector. Check for no send-after-close, no retained cancelled channels, correct per-subscriber order and no additional hot-path allocations. Keep the simpler implementation if measurement does not justify the change.

## Health and configuration

### P1 · [#60](https://github.com/gosuda/spira/issues/60) Discard obsolete health probes and resynchronize dashboard rows

Use the registration that started the poll to decide whether its result is still current. Refresh the dashboard from authoritative state after a subscription starts or reconnects.

- [Bind each poll completion to its registration](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/admin/admin.lgo#L298-L320). Block A’s healthy response, register B under the same name, then release A. B must stay unknown and the event stream must stay quiet until a B probe completes. Repeat after deleting and recreating the same URL. An identical registration that preserves the record must accept the outstanding result.
- [Reconcile the dashboard after a gap](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/admin/admin.lgo#L193-L202). Change a row once between page load and subscription, then keep it stable. Repeat after a dropped event and removal. The dashboard must converge without a second transition. A stalled viewer must leave a fast viewer unaffected.

### P2 · [#75](https://github.com/gosuda/spira/issues/75) Keep readiness results and metric series deterministic under load

Use one report deadline and a deterministic order for readiness checks. Keep a literal label value named `overflow` separate from the aggregate for excess tuples.

- [Budget the whole readiness report and choose a stable check order](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/ops/ops.lgo#L48-L87). Run two blocking, context-aware checks and a fast one under a short parent deadline. Verify stable admission order, a complete ordered failure report and no new work after cancellation. A healthy run remains 200 and `/ops/live` never waits on checks.
- [Separate a literal overflow tuple from the aggregate](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/meter/meter.lgo#L193-L218). Insert a literal `overflow` first, fill 998 other distinct tuples, then add excess tuples. The original count must stay unchanged. The aggregate must carry only excess counts. Check exactly 1000 distinguishable series, stable order and a multi-label histogram.

### P2 · [#76](https://github.com/gosuda/spira/issues/76) Honor the single-response contract for remote configuration

Return the first remote configuration response to the status check. Stop after the first redirect and report the original status.

- [Report the initial redirect status and stop there](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/config/config.lgo#L66-L92). Use two counted `httptest` handlers. Have the first return 302 or 307 with a valid location and the second return a valid object. Require the first status, exactly one request and no second handler call. Preserve the direct 200 and 503 controls.

## Tooling and release evidence

### P1 · [#83](https://github.com/gosuda/spira/issues/83) Publish repeatable gate results for each reviewed revision

Build the exact LoGOs revision recorded by the candidate. Publish gate and engine results with that candidate’s SHA. Use separate temporary directories for ejection and compare behavior after rebuilding.

- [Build the exact baseline and record the environment](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/justfile#L1-L17). Run from a clean Depot Linux runner without maintainer paths. Show a passing baseline with a cold cache, a passing warm rerun and an explicit failure when the selected pin is missing. Preserve the existing cgo policy.
- [Expose the existing gate and database matrix as named checks](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/justfile#L9-L24). Demonstrate a failed SQL drift check, failed browser assertion and missing engine fixture in trial branches. Confirm the corresponding checks fail visibly. A skipped engine job must stay distinguishable from a passing run.
- [Isolate ejection runs and prove behavior after ejection](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/justfile#L100-L117). Start two eject runs concurrently. Both upstream builds must succeed from their own outputs. Interrupt one and verify the other survives. Compare status, headers and body on a small deterministic route, including a failed bind. Avoid volatile IDs in the oracle.

### P2 · [#81](https://github.com/gosuda/spira/issues/81) Make project creation recoverable and dev restarts reliable

Render a new project in a private staging directory, then publish it without replacing an existing target. Retain the last complete watcher snapshot and stop the dev command when its frontend exits.

- [Publish the generated project only after rendering succeeds](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/spira/new.lgo#L82-L93). Force a late write failure in a disposable fixture. Require an immediate retry to succeed without manual cleanup. Run two generators against the same destination and verify that only one succeeds. Preserve any file added by another writer and leave no partial replacement line.
- [Compare only complete watcher snapshots](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/spira/dev.lgo#L172-L223). Make a watched subtree temporarily unreadable, then restore it unchanged. Require a diagnostic and zero false restarts. A real deletion must restart once on the next complete scan. Check root removal and the existing hidden-directory exclusions.
- [Surface unexpected frontend exit](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/spira/dev.lgo#L40-L75). Start a short-lived frontend fixture that exits zero, then one that exits nonzero. The top-level command must report the role, finish and reap its process group. SIGTERM must still stop both roles cleanly.

### P2 · [#82](https://github.com/gosuda/spira/issues/82) Run the generated application through the same frontend contracts

Keep the Solid renderer and build plugin together in new projects. Run type checks and browser fixtures against the rendered scaffold and enforce parity with the source application.

- [Keep the supported renderer and build plugin together](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/frontend/package.json#L19-L34). Generate a clean app, install using the recorded lock, build it and click a real Solid island. Check the React and Svelte fixtures too. Repeating installation should produce no lock drift.
- [Exercise the generated browser code in the gate](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/spira/templates/justfile.tmpl#L8-L18). Plant a type error that still transpiles and require a failing generated gate. Load a generated page, submit its form, navigate to the Inertia page and exercise an island. A clean app must pass without a preexisting workspace build.
- [Prevent future template behavior drift](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/spira/new.lgo#L329-L365). Run the wire rejection cases and cleanup cases against a rendered scaffold. Change only one scaffold module in a temporary copy and verify that the shared test fails. Restore it and require both targets to pass.

## Acceptance

For each shutdown test, check for work still in flight after a short wait and for complete cleanup after a second wait. Run concurrency cases under the race detector. Keep raw samples for the subscription benchmark, including subscriber counts and the publish schedule. Capture the failing assertion on the parent revision and the same assertion passing on the repair. For an extension, agree on the new contract first. Keep [the contribution checks](../../CONTRIBUTE.md) with the changes that implement it.
