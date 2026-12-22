# Reproduce the baseline

These are characterization probes for Spira revision `5cb77df4accd3ae4feb9916ba9ce61b59d28b120`. A passing assertion means the observed baseline was reproduced. The scripts deliberately check the old behavior so a repair can break their expectations. See [the tracker](https://github.com/gosuda/spira/issues/84) for desired behavior. These are optional checks for the base revision. Keep them out of the regression gate.

Run from the repository root with Node.js 24.24.0. The five Node probes use built-in modules. The optional parser check needs Python and lxml 6.1.1. Neither command needs a running service.

~~~sh
node docs/stabilization/probes/run.mjs .
uv run --no-project --offline python docs/stabilization/probes/placement.py
~~~

The Node runner checks 16 Git blob IDs and compares standard output to each capture. It stops on a mismatch. Node versions may format output differently. Run a single script with the same root argument to diagnose differences. The [source manifest](inputs.json) records the expected Git blob IDs. The scripts also work with an unpacked source tree containing those files. Compare their blob IDs with `git hash-object` if the tree lacks Git metadata.

## SQL

[sqlite.mjs](sqlite.mjs) extracts the checked-in SQLite statements from `sqliteSessionStmts`. Two connections share a disposable file. The reader takes a cursor before the writer commits a boundary and summary. It then reads after the old cursor and filters rows by event type, as the old implementation does. The labels are event IDs. The fixture isolates row visibility and does not decode an AI message. A fresh cursor and a pre-commit read are the controls.

The remaining SQLite cases use minimal SQL and ASCII filenames to isolate ordering, duplicate insert columns and private connection visibility. They do not execute the migration planner, ORM or pool. [Captured output](sqlite.expected.txt) used Node's SQLite 3.54.1.

## Frontend

[islands.mjs](islands.mjs) strips TypeScript types from the island module and WASM adapter. It rewrites local imports into in-memory modules. The test provides a small custom-element fixture with explicit connection callbacks, a registry, a document lookup, a fake Go runner and stand-ins for JavaScript renderers. It runs the same cases on the workspace and scaffold template source. No external site or browser is involved.

| Output | Interpretation |
|---|---|
| `ids` | Existing ID, allocated ID, earlier element text and new host text. Only the new host should change. |
| `props` | Loader count, remaining fallback children and errors. Empty text was accepted while a different malformed value was rejected. |
| `detachDuring`, `detachAfter` | Disposal count when removed synchronously inside the adapter versus after mounting. |
| Integer keys | Original number as a key. The value is the serialized text handed to the Go runner. |
| `loader`, `badHandle`, `start` | Remaining fallback children, errors logged and unhandled promise rejections. The first case is a loader failure control. |

[Captured output](islands.expected.txt) shows both runs. Run the browser and ticker fixtures described in [#67](https://github.com/gosuda/spira/issues/67) and [#68](https://github.com/gosuda/spira/issues/68) before accepting a repair.

## Additional checks

- [Compaction](boundaries.mjs) compares the original message filter with two alternative reads. One trims rows through the last boundary before filtering. One selects the latest boundary and visible rows in a single SQLite statement. [Five schedules](boundaries.expected.txt) include another session, ordinary append, multiple markers and an empty summary. The earlier snapshot can be valid if no later message is included.
- [Shop and joins](shop.mjs) uses the seven up migrations and checks the cart SQL against the generated constants. It repeats four stale removes with and without a fresh AUTOINCREMENT schema. The [log](shop.expected.txt) also compares left and inner join rows. Gaps in automatically allocated IDs are expected. This control cannot prove that an upgrade is safe for old forms.
- [Slot movement](slots.mjs) runs both checked-in sources with a small fixture. [Counts and order](slots.expected.txt) describe calls and visible entries, independent of wall time. The fixture models observation beginning only when the implementation calls observe. It does not measure browser speed.
- [Slot placement](placement.py) parses a fixed document fragment. [The log](placement.expected.txt) records the observed element count and literal markup. The Python fixture uses the installed lxml package. Browser confirmation is still required.
