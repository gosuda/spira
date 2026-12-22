# Storage, generated SQL and shop data

Proposal for [Spira stability work](https://github.com/gosuda/spira/issues/84) at [5cb77df](https://github.com/gosuda/spira/commit/5cb77df4accd3ae4feb9916ba9ce61b59d28b120). This plan covers 20 checks across 11 issues. P1 identifies the first repairs to reproduce. P2 covers follow-up changes and contract decisions.

Validate the full migration plan before the first change. Then test the mapping from stored rows to application values, including generated code and stale forms.

Reproduce the missing migration and duplicate-column cases on disposable SQLite databases first. Use the same fixtures to check MySQL and the network engines with `just engines` from a clean checkout. Build generated consumers before evaluating the shop against a changed schema.

## Evidence so far

SQLite retained the first value of a duplicate insert column. A left join added a pair of NULLs while preserving the projected names. The shop SQL deleted the replacement in four stale-form schedules. The fresh AUTOINCREMENT control protected all four. It leaves upgrades with previously deleted IDs to be tested.

## Migration history

### P1 · [#54](https://github.com/gosuda/spira/issues/54) Validate the complete migration plan before applying or undoing steps

For applied steps A, B and C, supply only A and C and try rollback counts one and two. Resolve all applied names before writing. Order applied stems by their reconstructed filenames so `001-a.up.sql` still precedes `001.up.sql`.

- [Check the whole history before the first down](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/migrate/migrate.lgo#L234-L291). Run both counts against separate populated databases. Require `migrate.order_mismatch` and unchanged schema, user rows and ledger. A complete plan must still undo C alone for count one.
- [Give filenames and database rows one order](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/migrate/migrate.lgo#L40-L60). Apply the paired files twice and roll back one step. Only `001-a` should remain. Repeat under a non-default database collation and prove that a genuinely different prefix still fails.

### P1 · [#57](https://github.com/gosuda/spira/issues/57) Report a partial MySQL migration when ledger writes fail after DDL

Once MySQL has applied DDL, report the exact step and which side of the ledger operation failed. A commit failure can leave the result uncertain. Require inspection before any retry.

- [Classify failures after an up statement](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/migrate/migrate.lgo#L190-L217). In the MySQL engine fixture, make a real ledger insert fail after a successful table creation. Check the table and ledger independently. Require `migrate.partial_ddl` and the original cause.
- [Apply the same rule to down and commit failures](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/migrate/migrate.lgo#L220-L232). Make the ledger delete fail after the down changes the table. Verify the retained row and the reported step. Exercise an interrupted commit where supported. A connection failure before execution must still return `migrate.unavailable`.

### P2 · [#74](https://github.com/gosuda/spira/issues/74) Detect incomplete schema reversals on network databases

Compare the schema at each rollback boundary, including ordinal positions, type dimensions, indexes and constraints. Exclude transient engine-generated details.

- [Include type dimensions and column order](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/migrate/fingerprint.lgo#L74-L82). Add a second step that changes a type dimension. Leave the wrong width or scale after its down. Require `migrate.not_reversible` naming step two. Restoring the exact original definition must pass.
- [Include user indexes and constraints in the comparison](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/migrate/migrate.lgo#L294-L330). Create a table, then create an index. Supply a no-op second down and require failure before the table disappears. Repeat with a changed unique constraint. A correct full reversal must pass on each supported engine.

## Pools and ORM writes

### P1 · [#56](https://github.com/gosuda/spira/issues/56) Reject ambiguous ORM column mappings before writing rows

Resolve each effective column name once before generating SQL. Reject a second field claiming the same ordinary or version column, and preserve dialect rules for quoted identifiers.

- [Reject duplicate ordinary columns](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/orm/table.lgo#L76-L128). Use two fields tagged `col:"name"` with unequal values. Call `Add` and require `Flush` to report `db.ErrShapeMismatch` before any insert. Assert the table is empty. Include explicit and generated keys.
- [Enforce a single owner for the version field](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/orm/table.lgo#L117-L145). Map two signed fields to the version column and require the existing shape fault before writing. Retain the duplicate-key rejection and a valid table whose version starts at one and advances once.

### P1 · [#58](https://github.com/gosuda/spira/issues/58) Close pool admission before draining cached statements

Stop accepting new work before draining the prepared-statement cache. Track one close operation for the entire pool and let each waiter apply its own deadline.

- [Prevent a late prepare from repopulating the cache](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/db/cache.lgo#L96-L145). Extend the blocked SQLite statement case. Try a new query while close is waiting, then release the first query. Require a closed-pool error, zero prepared statements and a completed shutdown. Also force a prepare started before the closing mark to finish after it.
- [Let every Stop caller wait on the same cleanup](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/db/db.lgo#L346-L382). Hold a statement, call Stop with short and long deadlines, and show that the first timeout does not report success to the second. After release, both a patient waiter and a later call must observe the final result.

### P2 · [#73](https://github.com/gosuda/spira/issues/73) Give private SQLite memory databases a single connection by default

Use a single connection by default for a private SQLite memory database. Keep explicit shared memory distinct and document the cost of holding a result open during a nested checkout.

- [Separate private memory from explicitly shared memory](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/db/db.lgo#L86-L93). Hold rows open to force a second checkout. A short deadline should expire while the private connection is occupied. Release it and verify the same table and rows remain. Compare `:memory:`, a private memory URI, a shared URI and a real file.
- [Prove connection identity under load and document the tradeoff](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/db/inmemory_test.lgo#L93-L124). Require bounded cancellation instead of an indefinite nested checkout. Verify explicit shared-memory limits remain effective, the final idle connection survives, and ordinary file pools still expire connections.

## Generated packages

### P1 · [#86](https://github.com/gosuda/spira/issues/86) Generate valid enum checks and complete ORM key types

Emit a successful return for each declared enum member. Resolve the underlying key even without an explicit alias so the generated table always has two type arguments.

- [Return true for every declared enum member](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/sqlc-gen-spira/gen.lgo#L85-L99). Generate the existing PostgreSQL mood fixture. Call `Valid()` for each constant and for an unlisted string. Require true for all declared values and false for the other. Repeat with one value, an empty list and a reordered list.
- [Use the resolved key type when no alias is requested](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/sqlc-gen-spira/model.lgo#L296-L328). Compile a consumer that assigns `store.ItemTable` to `orm.Table[store.Item, int64]`. With `key_type` set to `ItemID`, require the named type. A table without a key must still omit the table variable.

### P1 · [#87](https://github.com/gosuda/spira/issues/87) Preserve nullable query fields when reusing generated entities

Reuse a full entity only if its fields match the result’s types and nullability. Preserve optional values on the unmatched side of an outer join.

- [Require compatible types before selecting the catalog struct](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/sqlc-gen-spira/model.lgo#L750-L771). Generate a `:many` query with explicit nullable metadata. Require `int64?` and `string?` fields, one present pair and one absent pair. The inner join must still return the original entity and only the matched row. Repeat with the pinned sqlc and record its actual output metadata separately.

### P2 · [#88](https://github.com/gosuda/spira/issues/88) Check generated filenames and imports before emitting sqlc output

Reserve `models.sql.lgo` and check both `models.sql` and the pair `one/list.sql`, `two/list.sql` before emitting files. Derive time imports from each output’s declarations.

- [Reserve the model filename and reject duplicate destinations](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/sqlc-gen-spira/gen.lgo#L20-L32). Test the reserved filename and the two directory paths with distinct query names. Require a deterministic error and no partial file list. Two queries from one source should still share one file. Different basenames must still yield distinct files.
- [Choose time imports per output file](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/cmd/sqlc-gen-spira/gen.lgo#L49-L81). Compile the generated package for a query-only timestamp and a timestamp parameter. Check that only the query file imports time. Retain the time import for a real timestamp model field and omit it from a query that only returns the model by name.

## Shop data and startup

### P1 · [#85](https://github.com/gosuda/spira/issues/85) Keep stale cart forms from removing a replacement item

An old Remove action can address a newer cart line after row ID reuse. Keep live quantity changes on the same line. Give new lines distinct identities and handle old forms when upgrading.

- [Give each newly created line a distinct identity](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/example/shop/cart/views.lgo#L27-L44). Exercise remove and checkout, each followed by a replacement of the same or a different product. Reuse the stale form and require the replacement and count to stay unchanged. A new form must remove it once. Verify migration up and down on a populated cart and include an old form with a previously deleted high ID.

### P2 · [#93](https://github.com/gosuda/spira/issues/93) Close the shop database on startup failures before supervision

Close a pool on any failed preparation or assembly step. Transfer ownership only once the application is returned. Keep the original failure and any cleanup error.

- [Clean up a partially prepared pool](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/example/shop/main.lgo#L346-L369). Create a disposable named shared-memory database with a conflicting table. Keep a fixture connection open through the failed migration, then close it. A new connection to the same name must see no surviving tables. Repeat with cancellation during setup and check the original error is still discoverable.
- [Cover the gap between successful preparation and returning the application](https://github.com/gosuda/spira/blob/5cb77df4accd3ae4feb9916ba9ce61b59d28b120/example/shop/main.lgo#L73-L129). Call `AssembleForTest` with a distinct shared-memory database, development assets and a malformed listen address. After the expected address error, reopen that database and verify the orders table is absent. A successful assembly must keep its database usable until normal stop. Repeat the failure in the same process.

## Acceptance

Keep the per-pool migration turn and one transaction per step. Run the affected package tests with the race detector, record a clean engine run and run the shop SQL drift check. A generated declaration must also compile in a separate consumer. Capture the failing assertion on the parent revision and the same assertion passing on the repair. For an extension, agree on the new contract first. Keep [the contribution checks](../../CONTRIBUTE.md) with the changes that implement it.
