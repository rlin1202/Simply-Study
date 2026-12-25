<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

---

## Simply Study — Project Rules

### Docs (Read Before Building)
- `docs/scope_release_plan.md` — v1–v3 scope and feature rules
- `docs/database_schema_reference.md` — 15-table v1 schema, constraints, and SQL invariants
- `docs/design_system_specification.md` — WCAG 2.2 AA tokens, shadcn/ui contract, and layout rules
- `docs/tech_stack_ops_reference.md` — Stack rationale and free-tier limits

### Commands
- `pnpm dev` — Local dev server (requires `docker compose up -d` for Postgres on port `55432`)
- `pnpm lint` — ESLint (enforces `no-restricted-imports` on raw `db`)
- `pnpm typecheck` — `tsc --noEmit`
- `pnpm test` — Vitest against local Docker Postgres
- `pnpm build` — Production Next.js build
- `pnpm db:generate` — Generate versioned Drizzle SQL migration
- `pnpm db:migrate` — Apply migrations to local Docker Postgres

### Hard Architectural Guardrails
1. **Tenant Isolation:** Every user-owned table has `user_id` + unique `(user_id, id)`. All DB queries live in `db/queries/` and require `userId`. Never import raw `db` outside `db/` or `tests/`.
2. **No `@supabase/supabase-js` for DB:** Query exclusively through Drizzle (`pg` driver). Keep RLS enabled with zero public policies on all `public` tables.
3. **Migrations:** Always use versioned SQL migrations (`db:generate` + `db:migrate`), never `drizzle-kit push`. Never touch production DB URLs.
4. **Advisory Locks:** Always run `SELECT pg_advisory_xact_lock(...)` as its own separate statement inside a transaction before reading `MAX(...)` or running a recursive CTE.
5. **UI & Accessibility:** Follow `docs/design_system_specification.md` strictly—semantic tokens only (no raw hex or default Tailwind colors), `border-input` on interactive controls, keyboard parity for all Kanban moves, and `aria-live="off"` on per-second Focus timer ticks.
6. **Workflow:** One small feature per branch. Do not commit or push without explicit approval. Log key takeaways in `AGENT_LOG.md` after each feature branch.
