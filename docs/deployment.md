# Simply Study: Deployment Guide

How the app goes online, and how to update it. Everything here is free. Ryan does the steps with accounts and passwords. Agents never get the live database's password.

## Design

```
browser --HTTPS--> Vercel (Next.js, Washington D.C.) --verified TLS--> Supabase pooler :6543 --> Postgres
your computer (migrations only) ------verified TLS--> Supabase pooler :5432 --> Postgres
```

| Choice | Why |
| :--- | :--- |
| **Separate live database** | Local work and tests keep using Docker. Nothing on your computer connects to the live database except `pnpm db:migrate:live`. |
| **Transaction pooler (6543) for the app** | Vercel starts more servers under load, and each opens its own connections. The pooler lends a real connection for one transaction at a time, so many servers can share a few. |
| **Session pooler (5432) for migrations** | A migration should keep one connection from start to end. Supabase's direct address is IPv6 only on the free plan, which many home networks don't have. |
| **Verified TLS** | `pg` connects in plain text unless told otherwise. The app refuses a remote database without `DATABASE_CA_CERT`, the certificate that proves the server is Supabase. |
| **Same region for both** | One page makes several queries, and each one waits for a round trip. Vercel runs in `iad1` (`vercel.json`), so the database belongs in `us-east-1`. |
| **Only `main` is deployed** | `vercel.json` turns off preview deployments. A preview of unreviewed code would need live secrets or a third database. |
| **Migrations by hand** | If the build did it, a build that fails later would leave the live database a version ahead of the live code, and nobody would have looked first. |

## First deployment

### 1. Create the database

1. At [supabase.com/dashboard](https://supabase.com/dashboard), create a project on the Free plan. Choose the region **East US (North Virginia)**, `us-east-1`.
2. Let it generate the database password and save it in a password manager. If you make your own, use only letters and digits, because other characters must be percent-encoded in a URL.
3. Turn the **Data API** off (Integrations, Data API). The app doesn't use it. Every table also has row level security without policies, so this is a second lock.
4. In the project's Database Settings, under SSL Configuration, turn on **Enforce SSL** and download the certificate, `prod-ca-2021.crt`.

### 2. Create the tables

1. Press **Connect** in Supabase and copy the **Session pooler** string (port 5432).
2. Create a file named `.env.deploy` next to `package.json`. Git ignores it, and neither Next.js nor the tests read it. Never put these values in `.env` or `.env.local`: the app and the tests on your computer would then use the live database.

   ```
   DATABASE_URL="postgresql://postgres.<project>:<password>@<pooler host>:5432/postgres"
   DATABASE_CA_CERT="-----BEGIN CERTIFICATE-----
   ...the whole content of prod-ca-2021.crt...
   -----END CERTIFICATE-----"
   ```
3. Run `pnpm db:migrate:live`. Supabase's Table Editor should then show 18 tables (15 before version 3.0). Always check there, because the command can mislead:
   - **It says it worked, but there are no tables.** `DATABASE_URL` is missing from `.env.deploy`, so the command used the local database from `.env`.
   - **It stops at "applying migrations..." without an error.** The connection failed, and drizzle-kit doesn't print why. Check the host, the port, the password and the certificate.

### 3. Create the project on Vercel

1. At [vercel.com/new](https://vercel.com/new), sign in with GitHub on the Hobby plan and import `Simply-Study`. Don't deploy before the variables are in.
2. Add these environment variables for **Production** only:

   | Name | Value |
   | :--- | :--- |
   | `DATABASE_URL` | The **Transaction pooler** string (port **6543**), with the password filled in. Not the direct one, whose host starts with `db.` |
   | `DATABASE_CA_CERT` | The whole content of `prod-ca-2021.crt`, with the BEGIN and END lines and without quotes. On a Mac, `pbcopy < prod-ca-2021.crt` copies it |
   | `BETTER_AUTH_SECRET` | A new one, not the local one: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
   | `BETTER_AUTH_URL` | `https://<project name>.vercel.app`, corrected in step 4 if needed |
   | `ADMIN_EMAIL` | Your email |
   | `GMAIL_USER`, `GMAIL_APP_PASSWORD` | The app's Gmail account, with a new app password for the live app |
   | `CRON_SECRET` | For the morning email and the emails about reminders, since version 3.0. Made like `BETTER_AUTH_SECRET`: at least 16 characters, without a line break at the end. Vercel sends it along when it starts the job, and nobody else can start it |
   | `ENABLE_EXPERIMENTAL_COREPACK` | `1`, so that Vercel uses the pnpm version from `package.json` |
   | `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Optional. A new secret, made like `BETTER_AUTH_SECRET`. It keeps the ids of the app's actions the same between builds, so a tab that is open during a release can usually go on saving |

3. In the project's settings, under Environment Variables, keep **Automatically expose System Environment Variables** on. The check of the settings during the build and the live check both need it. If it is off, the first is skipped without a message, and the second fails and says so.
4. Deploy.

### 4. Connect the real address

1. Look up the address under the project's Domains. Vercel changes the name if someone else already has it. If it differs from `BETTER_AUTH_URL`, correct the variable. No slash at the end.
2. **Google:** in the [Google console](https://console.developers.google.com/auth/clients), create a second OAuth client for the live app with the redirect URI `https://<address>/api/auth/callback/google`. Under Audience, press **Publish app** so it isn't left in testing.
3. **GitHub:** [register a second OAuth app](https://github.com/settings/applications/new) with the callback URL `https://<address>/api/auth/callback/github`.
4. Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` on Vercel, for Production only.
5. Redeploy from the Deployments page. Changed variables only reach new deployments.

### 5. Check it

Use the address from `BETTER_AUTH_URL`. Vercel's Visit button may open the address of a single deployment, where signing in fails.

- [ ] `https://<address>/api/auth/ok` answers `{"ok":true}`. A page such as `/login` loads even when the database can't be reached.
- [ ] Signing up by email delivers the email with the house on top, and its button opens the live address. If Gmail refuses the server, Vercel's log says so. Then move to Resend (`.env.example`).
- [ ] Google and GitHub sign-in work.
- [ ] A task, a note and an uploaded .ics file are still there after a reload.
- [ ] In Supabase's Table Editor, `rate_limit` has keys that start with your own IP address, not `no-trusted-ip`. The sign-in limits per network depend on it.

## Updating the live app

Run the tester round and the test sweep in `testing.md` first. Merging `dev` into `main` deploys within minutes. If it contains new files in `drizzle/`:

1. Run `pnpm db:migrate:live` from the `dev` branch **before** merging. The old code keeps running against the new tables for a moment, so a migration may add things but not remove or rename what the old code uses.
2. Merge.
3. Remove old columns in a later release.

After each release, mark the version as released in `scope_release_plan.md` and update what the docs still call planned, in the next pull request into `dev`.

After every push to `main`, the **Live check** workflow waits until the new version is live. Then it asks `/api/health` for a real database query and `/api/auth/ok` for the sign-in settings. If it fails, GitHub emails you, and Vercel's log has the reason. After changing a variable on Vercel and redeploying, start it by hand: GitHub, Actions, Live check, Run workflow.

To undo a bad release, use Instant Rollback on Vercel. It brings back the old code, not the old database.

## Limits to know

- **Supabase pauses a free project** after about a week with little use. The app then shows errors until you press Resume in the dashboard. Supabase emails a warning first.
- **There are no automatic backups** on the free plan yet. This repository is public, and so are the files its workflows save, so a backup job must encrypt the dump or store it somewhere else.
- **The job for the morning email and the emails about reminders** runs about 3,000 times a month, and Vercel Hobby allows 5,000 runs of schedules. The dashboard lists every run under Schedules. A run that fails is not repeated, but the next one is 15 minutes later.
- **Vercel Hobby** is for non-commercial use and keeps logs for one hour.

## When something fails

| Message in the log | Fix |
| :--- | :--- |
| `Settings on Vercel need fixing` (build log) | Correct the variables it names, for Production, and redeploy. The old version stays live meanwhile. |
| `DATABASE_CA_CERT is not set` | Add the certificate for Production and redeploy. |
| `UNABLE_TO_VERIFY_LEAF_SIGNATURE` or `self-signed certificate in certificate chain` | The certificate is cut off or from another project. Paste the whole file again. |
| `getaddrinfo ENOTFOUND db.<project>.supabase.co` | `DATABASE_URL` is the direct address. Use the Transaction pooler and redeploy. |
| `Connection terminated due to connection timeout` or `timeout exceeded when trying to connect` | If every page fails, check whether Supabase is paused. If it happens now and then, the problem that version 2 fixed is back. See "Live database timeouts" in `scope_release_plan.md`, option B. |
| `password authentication failed` | Use the pooler's user, `postgres.<project>`, and percent-encode special characters. |
| `Invalid origin` (403) | The app was opened at an address other than `BETTER_AUTH_URL`. |
| `redirect_uri_mismatch` | The address at Google or GitHub must match `BETTER_AUTH_URL` exactly. |
