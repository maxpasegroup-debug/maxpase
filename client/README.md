# Nice Jobs

Nice Jobs runs on Node.js with an Express MVC server and a Next.js React frontend. The landing page, introduction, account flows, participant dashboard and workforce tools use the original components and styles. PostgreSQL stores operational records. Prisma provides typed queries. Cloudflare R2 stores private uploaded practice videos and files.

## Project layout

- `client/` contains React components, styles, fonts, public assets, and Next.js page entry points.
- `server/routes/` maps HTTP methods and URLs to Express controllers. `server/controllers/` handles API requests and form submissions, and `server/services/` contains the business logic.
- `server/models/` contains the Prisma schema, PostgreSQL migrations and database client. `server/views/` contains the server-rendered pages. React form actions in `server/view-actions/` forward submissions to Express and apply the returned session cookies and redirects.

Local development uses the Next.js CLI, which serves the frontend and forwards API requests to the Express controllers on the same port. The production entry point is `server/index.ts`.

## Frontend conventions

- Pages in `client/src/app/` and views in `server/views/` share the HeroUI v2 controls in `client/src/components/ui/`. Use `Form`, the shared fields and `SubmitButton` for forms, `Feedback` for alerts and toasts, and `primitives.ts` for standard HeroUI controls.
- Import `Image` and `PrivateImage` from `@client/components/ui/media`. Give responsive public images a `sizes` value. Use `PrivateImage` for authenticated previews so the browser sends the viewer’s cookies to the file handler.
- Import named Server Functions from `@server/view-actions/ssr-function`. Add the implementation to a domain module with `"use server"` and export it from `server/view-actions/ssr-function.ts`. Uploads with progress, audio and video playback, and file downloads use browser-visible routes for binary data.
- The shared `Form` supplies the CSRF token on mutations. The form transport validates the request origin and token, then signs the internal Express command with a route-bound JWT. Direct uploads send the token in the `X-CSRF-Token` header. Set field constraints for browser feedback and validate submitted values in the server schema. Use `plainText` for user-authored plain text and render it as React children. Credentials and identifiers use their own validators.

## Run locally

Run the install, database and verification commands from `server/`. Declare shared packages, including HeroUI and Tailwind, in `server/package.json`. Both applications resolve the same installation through the repository's `node_modules` link. Running `npm ci` in `client/` also installs the server lockfile.

Set a PostgreSQL `DATABASE_URL` in the private server environment. A separate `NICEJOBS_POSTGRES_URL` takes precedence for an explicitly selected destination. For local development, `npm run db:start` starts a password-protected, loopback PostgreSQL instance on port 55433. Set `NICEJOBS_PG_BIN` if PostgreSQL's utilities are outside your PATH. The generated local connection settings are in `server/.local/postgres/connection.env`. Copy the entry into the server's private environment or load it before running application commands.

```sh
# From the project root
cd server
npm ci
# Start the local PostgreSQL server if needed
# npm run db:start
npm run db:setup
npm run seed
cd ../client
npm run dev
```

Open [Nice Jobs](http://localhost:3000). The original local URLs under `/sites/jobs` also work. The readiness endpoint is `/api/ready`.

For backend development, run `npm run dev` from `server/`. Nodemon restarts the standalone Express API when you save server code. Its health endpoint is [http://127.0.0.1:4000/api/health](http://127.0.0.1:4000/api/health). Set `API_PORT` in `server/.env` to use a different port.

For a fresh checkout, copy `server/.env.example` to `server/.env`, set the database connection and supply independent random values for `AUTH_SECRET`, `NICEJOBS_PIN_PEPPER`, and `NICEJOBS_OTP_SECRET`. Seed a new installation only after applying the database migrations.

## Database and private file migration

The canonical schema is [schema.prisma](../server/models/prisma/schema.prisma). Commit SQL migrations alongside schema changes. Run `npm run prisma:generate` to regenerate the typed client and `npm run db:setup` to deploy pending migrations. The baseline includes foreign keys, monetary checks and conditional uniqueness for incentive earnings.

1. Provision an empty PostgreSQL database. Give the migration process a read-only MongoDB connection in `MONGODB_SOURCE_URL` and a PostgreSQL destination in `NICEJOBS_POSTGRES_URL`. Apply `npm run db:setup`. For an existing installation, import before running the seed.
2. Run `npm run db:import-mongo`. It reads a consistent MongoDB snapshot, preserves original IDs (including the integer application sequence), checks every imported row, validates foreign keys, then commits. It rolls back on mismatches. A populated destination is verification-only. Run `npm run db:import-mongo -- --verify-only` to independently compare the stores.
3. Create a private Cloudflare R2 bucket with public access disabled. Set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` privately. Scope the credentials to object read/write on that bucket. Point `NICEJOBS_CONTENT_DIR` at the existing private files and run `npm run storage:import`. It verifies SHA-256 before and after copying, preserves resource IDs, and refuses to overwrite an existing object. Retain the original files as a backup.
4. Rehearse on a copy first. For a live cutover, stop writes on the source, repeat the import into a fresh destination, and compare both stores and all referenced files before directing traffic to PostgreSQL and R2. Keep the old stores available until verification is complete. Remove the MongoDB source credential from the application runtime after cutover.

Private content continues to use the app's authenticated media routes. The server checks the resource audience or lesson enrollment before streaming from R2 and forwards valid byte ranges for video seeking. Production uses private R2. Development can use local disk or an S3-compatible emulator by setting `R2_BUCKET` and `NICEJOBS_R2_LOCAL_ENDPOINT` to a loopback HTTP origin. Emulator mode always uses the dummy key and secret `nicejobs-local-test`. The standalone fictional participant demonstration still uses SQLite.

## Accounts and content

The seed sets up the organization, Career Hub, product, access definitions, and narrated introductions in English, Malayalam, Tamil, Hindi, and Kannada. Seeding adds missing languages and preserves existing drafts and publication choices. The public catalogue shows opportunities after publication. The introduction unlocks registration after playback is credited. Skip is available during development PIN testing. Applicants normally verify their email through Resend during signup. To test signup in development with PostgreSQL, set `NICEJOBS_DEV_SKIP_EMAIL_OTP=true` in `server/.env` and restart the dev server. New test applicants can choose a PIN directly. In this development mode, PIN signup and PIN sign-in for development test accounts allow repeated attempts without a cooldown. When the database is missing the organization, Career Hub product or applicant permissions, development PIN signup creates those records during registration. Their emails stay unverified, and their test sessions require development mode and this flag. Disk-backed development uploads use `server/.private/nicejobs-content`.

On localhost in development, the introduction player uses the packaged recordings if PostgreSQL is unreachable. It tracks those sessions in memory for up to 30 minutes and retries the configured database on later requests. Restarting the dev server clears offline sessions. Accounts and sign-in continue to use the configured database. A reachable database controls which recordings are published.

All users sign in at `/login` with their Nice Jobs mobile number and PIN. The gateway opens the workspace permitted for their account.

## Participant and Director workspaces

Today recommends an eligible action from the participant’s applications, published training or activated assignment. Learn opens the approved lesson and evidence requirements. My Plan saves a 30-day plan for the accepted opportunity the participant selects. It uses their personal goal, available time and the published incentive policy to estimate qualifying admissions. Earnings shows pending incentives, approved credits and payments with verified transfer receipts. Language selection applies only to the introduction recording. Registration and the participant dashboard use English.

The mentor builds practice sessions from the assigned training version, recorded reviewer feedback, deadlines and available time. To enable model-assisted ranking among eligible activities, set `NICEJOBS_MENTOR_MODEL` to the name of an installed Ollama model on the server at `127.0.0.1:11434`. If the model is unavailable, the recorded workflow supplies the next step. A model response can select only an eligible activity.

The Director workspace opens through the normal jobs gateway for an active verified HR appointment. Management actions require their assigned permissions and business scope. Academic Advisor and Defence Career Mentor are the two launch roles. Use the Director’s job setup to prepare their terms and the 30-day ALTT draft for review. The Director can edit proposed PBA fees, incentives, capacity and engagement terms in the opportunity draft. Participant disclosures and incentive calculations read the published commercial records. The final assessment records the human reviewer’s decision and next-month or exit steps. Previously configured 100-day programmes retain their schedules.

Issuing an approved offer and accepting it each send a PDF copy to the candidate’s verified email through Resend, using `RESEND_API_KEY` and `NICEJOBS_AUTH_FROM`. The offer records survive an email interruption. The Director can check provider acceptance or retry from the offer controls. PDF generation uses headless Chrome with local language fonts. Set `NICEJOBS_CHROME_BIN` if the executable is not named `google-chrome`. Email tests use an injected transport.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run test:postgres
npm run build
```

The PostgreSQL integration check creates a temporary database on the local server, exercises registration and session flows with a test email transport, then removes that database. Production requires a secure cookie, a strong authentication secret, a canonical HTTPS origin and a writable PostgreSQL deployment. The production readiness check also requires a valid `NICEJOBS_PIN_PEPPER`, `NICEJOBS_EMAIL_AUTH_ENABLED=true`, `RESEND_API_KEY`, `NICEJOBS_AUTH_FROM` and `NICEJOBS_OTP_SECRET`. Readiness checks access to the private R2 bucket and validates the email configuration locally. Actual delivery requires a working provider account and verified sender.
