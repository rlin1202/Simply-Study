# Simply Study

A calm place to study: track deadlines, plan your days, manage tasks, set reminders, focus, take notes and keep a journal. Anyone can sign up, and everyone sees only their own data.

Built with Next.js, Tailwind CSS and shadcn/ui, Drizzle ORM on Postgres, and Better Auth.

## Run it locally

You need Node 22, pnpm and Docker.

```bash
pnpm install
cp .env.example .env     # then fill in BETTER_AUTH_SECRET
docker compose up -d     # Postgres on port 55432
pnpm db:migrate
pnpm db:seed             # optional: three test accounts with made-up data
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Without email settings, sign-up links are printed in the terminal. `.env.example` explains the settings for email, Google and GitHub. `pnpm db:seed` prints the logins of the test accounts, which are described in [Testing](docs/testing.md#test-accounts-on-your-computer).

## Check your changes

```bash
pnpm lint
pnpm build
pnpm typecheck   # after the first build, which generates Next's types
pnpm test
pnpm test:e2e    # needs the build
```

## Documentation

- [Scope and release plan](docs/scope_release_plan.md): what each version contains
- [Missing features and ideas](docs/missing_and_nice_to_have.md)
- [Database schema](docs/database_schema_reference.md)
- [Design system](docs/design_system_specification.md)
- [Tech stack](docs/tech_stack_ops_reference.md)
- [Deployment](docs/deployment.md)
- [Testing](docs/testing.md)
- [Rules for contributors and agents](AGENTS.md)
- [Lessons learned](AGENT_LOG.md)
