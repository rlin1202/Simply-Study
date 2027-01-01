# Simply Study — Tech Stack & Ops Reference

**Budget:** $0/month (permanent free tiers), plus a domain name if email moves to Resend · **Scope:** Any student can sign up; non-commercial.

## Stack Summary
| Layer | Choice | Key Constraints / Notes |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.2+ (App Router, React, TS) | `logging: { browserToTerminal: true }`; version-matched docs in `node_modules/next/dist/docs/` |
| **Hosting** | Vercel Hobby | $0/mo, non-commercial; hosts UI + Route Handlers + Server Actions |
| **Prod DB** | Supabase Free Postgres | 500 MB DB, 5 GB egress, pauses after 7 days idle (1-click restore) |
| **Local/CI DB** | Local Docker Postgres 16 | Port `55432` locally; isolated from production |
| **ORM / Driver** | Drizzle ORM + `pg` driver | Interactive transactions + versioned SQL migrations (`generate` + `migrate`) |
| **Auth** | Self-hosted Better Auth (`@better-auth/drizzle-adapter`) | Lives in Postgres; Google, GitHub, or email and password with a username. Open sign-up, verified email required |
| **Email** | Gmail over SMTP (`nodemailer`), or Resend (HTTP API) | Gmail: free, no domain, 500 recipients per 24 hours, may block servers. Resend: free for 3,000/month and 100/day, needs a verified domain, and wins when both are set. With neither, links are printed locally, and email and password accounts are off online |
| **Scheduled job** | Vercel Schedules (beta) | Every 15 minutes, set in `vercel.json`: the morning email and the emails about reminders, at `/api/jobs/morning-email` behind `CRON_SECRET`. About 3,000 of 5,000 free runs a month |
| **File storage (no version yet)** | None. Option: Supabase Storage | Free, checked 2026-12-30: 1 GB in total, 50 MB per file, 5 GB egress a month; would need a single server-only storage module. See "Later" in `scope_release_plan.md` |
| **Text editor** | Tiptap 3 (MIT, on ProseMirror) | Only for editing. Notes stay Markdown in the database through our own converter (`lib/rich-text/`), because Tiptap's own dropped or changed text in 29 of 35 samples |
| **Testing** | Vitest + Playwright + ESLint + TS strict | CI merge gate against Docker Postgres |
| **Backups** | None yet. Planned: daily `pg_dump` (GitHub Actions) | Supabase Free has no automatic backups. The dump must be encrypted, because this repository's workflow files are public |

## Connection Strings & Ops Rules
Steps for going live and for updates: `deployment.md`.

- **Vercel Runtime (`DATABASE_URL`):** Supabase **Transaction Pooler**, port 6543 (`pg.Pool` capped at `max: 2`).
- **Live migrations (`pnpm db:migrate:live`):** Supabase **Session Pooler**, port 5432, from `.env.deploy` (run manually by human, never by agents). The direct host is IPv6-only on Supabase Free.
- **TLS:** a database that is not on localhost needs `DATABASE_CA_CERT`, or `db/connection.ts` refuses to connect.
- **GitHub Actions Backups (`pg_dump`, not built yet):** Use Supabase **Session Pooler on port 5432** (`pooler.supabase.com:5432`), because GitHub Actions runners are IPv4-only while Supabase Free's direct host is IPv6-only.
- **No `@supabase/supabase-js` for DB:** Always query through `db/queries/` with Drizzle + `userId`.

## AI Agent Roles
- **Claude Code:** Primary builder (one small vertical slice per branch).
- **Codex:** Automated PR code reviews.
- **Gemini:** Architecture research and second opinions.