# Agent Log

## 2026-12-25: v1 database schema

- **Superkeys:** declare `(user_id, id)` with `unique()`, not `uniqueIndex()`. drizzle-kit emits indexes after foreign keys, so an index-only key makes the migration fail.
- **Scoped `SET NULL`:** Drizzle cannot express `ON DELETE SET NULL (<col>)`. The four nullable composite FKs say `restrict` in TypeScript, and `drizzle/0001_rls_and_scoped_set_null.sql` is the source of truth. Check later generated migrations for changes to these FKs.
- **Advisory lock:** keep the lock in its own statement. Under `READ COMMITTED` a statement's snapshot is taken before it waits, so a combined lock and `MAX` reads stale data.
- **Invariant tests:** use raw SQL, assert the constraint name as well as the error code, and pair rejections with an accepted control. Adding a user-owned table means extending the seed and `V1_TABLES`.
- **Checks:** run `pnpm build` before `pnpm typecheck` on a fresh checkout, because the build generates Next's types.

## 2026-12-25: CI and Codex review rules

- **Gate vs. reviewer:** GitHub Actions is the deterministic merge gate. Codex only comments, so its rules cover what tests and lint cannot see.
- **Migration drift:** CI reruns `db:generate` and fails if `drizzle/` changes, which catches a schema edit without a migration.
- **ESLint gap:** the raw `db` rule misses `await import("@/db")` and `new Pool()`. A review rule covers them until ESLint does.
- **Not yet in CI:** Playwright E2E, which the scope doc requires.

## 2026-12-25: Close the raw database lint gap

- **Dynamic imports:** `no-restricted-imports` ignores `import()`, so `no-restricted-syntax` matches `ImportExpression` nodes too.
- **Block the driver, not `new Pool()`:** banning imports of `pg` and similar packages also covers `Client`, renamed imports and Drizzle's own connection helper.
- **Limit:** ESLint cannot check an import path built at runtime. The Codex review rule covers that.

## 2026-12-25: Codex review as a merge gate

- **Comments cannot block a merge:** Codex posts no check, so a small workflow turns its summary comment into a `codex-review` commit status.
- **Fail closed:** a status belongs to one commit, so an unreviewed push has none and stays blocked. Unknown states fail.
- **Trusted code:** `issue_comment` workflows run from `main`, so a pull request cannot change the script that judges it. It also means the status starts one pull request after the workflow is merged.
- **Violation test:** Codex caught 10 of 10 planted rule violations that `verify` passed, with no false alarms.

## 2026-12-25: Design tokens and themes

- **One source for colors:** components name a role (`bg-card`), and `.dark` changes what the role resolves to. No component needs a `dark:` color of its own.
- **No theme flash:** next-themes sets the class with an inline script before the first paint. That makes `<html>` differ from the server's HTML, hence `suppressHydrationWarning` there and nowhere else.

## 2026-12-25: `.ics` parser

- **Two levels of failure:** a cut-off or broken file is refused, because its missing events would look like deletions on a re-upload. A broken event is skipped and reported, and its UID goes in `unreadableUids` so a re-upload keeps the old copy.
- **Unfold before decoding:** `.ics` lines are folded by byte count, which can split a UTF-8 character.
- **Wall time to instant:** the offset depends on the instant you are looking for. Try the offsets from a day before and a day after, and check which one is consistent.
- **Rules are data to distrust:** `FREQ=SECONDLY` or `INTERVAL=0` is a few bytes that could keep a later expansion running forever, so the parser refuses them.
- **Not supported:** `RDATE`, `RANGE=THISANDFUTURE` and custom `VTIMEZONE` rules. Each is reported, never guessed.
