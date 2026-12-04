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

Participant bank details require `NICEJOBS_PAYOUT_DETAILS_KEY` in the server environment. Generate a separate 32-byte key per environment with `openssl rand -base64 32`. Retain the key securely alongside your recovery plan. Restoring an encrypted record requires the same key, and replacing the key requires re-encrypting existing records first.

## Database and private file storage

The canonical PostgreSQL schema is [schema.prisma](../server/models/prisma/schema.prisma). Commit SQL migrations alongside schema changes. Run `npm run prisma:generate` to regenerate the typed client and `npm run db:setup` to apply pending migrations. Restart the development server after changing the database connection or regenerating Prisma. Existing sessions must have a matching session record in the selected database.

Create a private Cloudflare R2 bucket and set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in the server environment. Give the credentials object read/write access to that bucket. PostgreSQL holds file IDs, access rules and checksums. The authenticated media routes stream file contents from R2 and support byte ranges for video seeking. For local testing, set `R2_BUCKET` and `NICEJOBS_R2_LOCAL_ENDPOINT` to use an S3-compatible emulator on `http://127.0.0.1`. The emulator credentials are both `nicejobs-local-test`.

To launch before the bucket is available, omit all R2 settings and set `NICEJOBS_ALLOW_UNCONFIGURED_R2=true`. Public pages and authentication work while private uploads and downloads return HTTP 503. Once you add the four R2 settings and redeploy, readiness checks the bucket and private file access resumes.

To copy existing private uploads to R2, set `NICEJOBS_CONTENT_DIR` to the original directory and run `npm run storage:import` against the PostgreSQL database containing the file records. The importer verifies the SHA-256 checksums, preserves file IDs and leaves the originals in place. The standalone fictional participant demonstration uses separate SQLite fixtures.

Run `npm --prefix server run storage:welcome` from the project root to upload the five welcome recordings and their shared cover to the private bucket. It verifies every object against the packaged file and can resume after an interruption. Once it succeeds, set `NICEJOBS_WELCOME_STORAGE=r2` and restart or redeploy the app to serve the recordings from R2 through the existing tutorial URLs.

## Accounts and content

The seed sets up the organization, Career Hub, product, access definitions, and narrated introductions in English, Malayalam, Tamil, Hindi, and Kannada. Seeding adds missing languages and preserves existing drafts and publication choices. The public catalogue shows opportunities after publication. Visitors start registration at `/signup`. After verifying their email code and setting their PIN, new applicants choose a language for the welcome tutorial at `/signup/introduction`. When the recording ends, **Replay** restarts the same language and **Skip** opens the welcome page immediately. The welcome page at `/signup/complete` opens automatically after eight seconds if the applicant makes no selection. To test signup in development with PostgreSQL, set `NICEJOBS_DEV_SKIP_EMAIL_OTP=true` in `server/.env` and restart the dev server. New test applicants choose a PIN directly and see the same tutorial before the welcome page. In this development mode, PIN signup and PIN sign-in for development test accounts allow repeated attempts without a cooldown. When the database is missing the organization, Career Hub product or applicant permissions, development PIN signup creates those records during registration. Their emails stay unverified, and their test sessions require development mode and this flag.

On localhost in development, the introduction player uses the packaged recordings if PostgreSQL is unreachable. It tracks those sessions in memory for up to 30 minutes and retries the configured database on later requests. Restarting the dev server clears offline sessions. Accounts and sign-in continue to use the configured database. A reachable database controls which recordings are published.

All users sign in at `/login` with their Nice Jobs mobile number and PIN. The gateway opens the workspace permitted for their account.

To invite an administrator for the Nice Jobs workspace, supply `NICEJOBS_ADMIN_NAME`, `NICEJOBS_ADMIN_EMAIL`, and `NICEJOBS_ADMIN_PHONE` to the operator process. Use an international mobile number with the country code. Run `npm --prefix server run admin:invite` from the repository root against the intended database. The recipient opens the emailed activation link, enters the six-digit email code, and chooses a PIN. The account becomes active when email verification succeeds.

## Participant and Director workspaces

Today recommends an eligible action from the participant’s applications, published training or activated assignment. Learn opens the approved lesson and evidence requirements. My Plan saves a 30-day plan for the accepted opportunity the participant selects. It uses their personal goal, available time and the published incentive policy to estimate qualifying admissions. Earnings shows pending incentives, approved credits and payments with verified transfer receipts. Language selection applies only to the introduction recording. Registration and the participant dashboard use English.

The mentor builds practice sessions from the assigned training version, recorded reviewer feedback, deadlines and available time. To enable model-assisted ranking among eligible activities, set `NICEJOBS_MENTOR_MODEL` to the name of an installed Ollama model on the server at `127.0.0.1:11434`. If the model is unavailable, the recorded workflow supplies the next step. A model response can select only an eligible activity.

The Director workspace opens through the normal jobs gateway for an active verified HR appointment. Management actions require their assigned permissions and business scope. Academic Advisor and Defence Career Mentor are the two launch roles. Use the Director’s job setup to prepare their terms and the 30-day ALTT draft for review. The Director can edit proposed PBA fees, incentives, capacity and engagement terms in the opportunity draft. Participant disclosures and incentive calculations read the published commercial records. The final assessment records the human reviewer’s decision and next-month or exit steps. Previously configured 100-day programmes retain their schedules.

Issuing an approved offer and accepting it each send a PDF copy to the candidate’s verified email through Resend, using `RESEND_API_KEY` and `NICEJOBS_AUTH_FROM`. The offer records survive an email interruption. The Director can check provider acceptance or retry from the offer controls. PDF generation uses headless Chrome with local language fonts. Set `NICEJOBS_CHROME_BIN` if the executable is not named `google-chrome`. Email tests use an injected transport.

## Verification

Run the following checks from `server/`. The [Railway build and runtime guide](../README.md#railway-build-and-runtime) gives the equivalent production build and start commands from the repository root.

```sh
npm run lint
npm run typecheck
npm test
npm run test:postgres
npm run build
```

The PostgreSQL integration check creates a temporary database on the local server, exercises registration and session flows with a test email transport, then removes that database. Production requires a secure cookie, a strong authentication secret, a canonical HTTPS origin and a writable PostgreSQL deployment. The production readiness check also requires a valid `NICEJOBS_PIN_PEPPER`, `NICEJOBS_EMAIL_AUTH_ENABLED=true`, `RESEND_API_KEY`, `NICEJOBS_AUTH_FROM` and `NICEJOBS_OTP_SECRET`. Readiness checks access to the private R2 bucket and validates the email configuration locally. Actual delivery requires a working provider account and verified sender.
