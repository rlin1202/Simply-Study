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
| **Storage (v2+)** | Supabase Storage | 1 GB free, 50 MB max file size; single server-only storage module |
| **Testing** | Vitest + Playwright + ESLint + TS strict | CI merge gate against Docker Postgres |
| **Backups** | Daily `pg_dump` (GitHub Actions) | Covers Supabase Free's lack of automatic backups |

## Connection Strings & Ops Rules
- **Vercel Runtime (`DATABASE_URL`):** Supabase **Transaction Pooler** (`pg.Pool` capped at `max: 2`).
- **Local Migrations (`DATABASE_URL_DIRECT`):** Supabase **Direct** connection string (run manually by human, never by agents).
- **GitHub Actions Backups (`pg_dump`):** Use Supabase **Session Pooler on port 5432** (`pooler.supabase.com:5432`), because GitHub Actions runners are IPv4-only while Supabase Free's direct host is IPv6-only.
- **No `@supabase/supabase-js` for DB:** Always query through `db/queries/` with Drizzle + `userId`.

## AI Agent Roles
- **Claude Code:** Primary builder (one small vertical slice per branch).
- **Codex:** Automated PR code reviews.
- **Gemini:** Architecture research and second opinions.