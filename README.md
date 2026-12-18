# Nice Jobs

Nice Jobs is a workforce portal for participants and staff. The Next.js frontend lives in `client/` and the Express server in `server/`. PostgreSQL stores accounts, sessions, workforce records, and practice resource metadata. The server stores uploaded practice videos, introduction media, and other resource files in a private Cloudflare R2 bucket and checks access before serving them.

## Run locally

Use Node.js 24 and npm. On a fresh checkout, copy [the environment template](server/.env.example) to `server/.env` and configure the authentication secrets. For the project-managed PostgreSQL database, follow the [local setup guide](client/README.md#run-locally) to initialize it and configure its connection. You can also set `DATABASE_URL` to an existing database.

Run these commands from the repository root to initialize the new database and start the web app.

```sh
npm --prefix server ci
npm --prefix server run db:setup
npm --prefix server run seed
npm --prefix client run dev
```

On subsequent runs, `npm --prefix client run dev` starts the project-managed database and applies its pending migrations automatically. The standalone API development command does the same.

Participants can [sign in locally](http://localhost:3000/sites/jobs/login). The administrator uses the [local admin dashboard](http://localhost:3000/sites/jobs/admin). Both accounts can stay signed in using separate tabs. Signing out of either dashboard ends only that session. Configure the [private R2 bucket](client/README.md#database-and-private-file-storage) to enable uploads and media playback.

## Practice review previews

In **Training → Practice reviews**, an authorized reviewer can open a submission and select **Preview** on any attachment. Documents appear as read-only page images. **Download** always returns the original. The viewer uses the signed-in admin session and keeps the files within NiceJobs.

The document worker runs on Linux x86-64 or arm64 with Landlock ABI 3 or newer and seccomp. Railpack installs Python 3, libseccomp2, LibreOffice Writer, Calc and Impress, Poppler utilities and fonts. The worker needs a writable private temporary directory and a local Unix socket for the LibreOffice profile. If isolation or conversion fails, the review retains the download link. The server removes single-page work files after rendering and keeps up to four multipage documents for two minutes of inactivity.

Run `cd server && node_modules/.bin/tsx scripts/test-practice-preview.ts` to check all seven document formats using the sample files without connecting to production storage.

## Railway build and runtime

Use the repository root as the Railway service's build directory. [railpack.json](railpack.json) installs dependencies from `server/package-lock.json`, builds the client, and starts the Express server. To reproduce those steps locally with production runtime settings, run these commands from the repository root.

```sh
npm --prefix server ci --include=dev --no-audit --no-fund
npm --prefix server run build
npm --prefix server start
```

Select the intended repository and release branch when connecting the Railway service. Set `APP_ORIGIN` to its exact public HTTPS origin so the generated Railway hostname accepts sign-ins. Participant emails link to the public NiceJobs login page at https://nicejobs.online/login.

[railway.json](railway.json) configures the pre-deploy command to apply pending migrations and seed the foundation records against the service's PostgreSQL database. The seed creates the product record required by readiness on a fresh installation.

The production server listens on `PORT`, which defaults to `3001`. Railway checks `/api/ready` before routing traffic to a new release. It checks PostgreSQL, authentication settings, and the configured private bucket. For a launch with private files temporarily unavailable, see the [R2 setup options](client/README.md#database-and-private-file-storage). The image includes Chromium and Noto fonts for offer PDFs and runs the web server as the `node` user.

### NICEJOBS ownership and admissions

The existing NICEJOBS portal administrator owns the platform. An active owner has all NICEJOBS permissions, including Finance, across its programmes. Settings → Admin permissions shows the owner and their effective access. New installations bind the owner during the administrator invitation. Activation and suspension still control whether the account can act.

Staff with an active placement can update admissions for their assigned programmes. A profile match lets a participant record their own learners. The tracker checks programme access again on each save and retains the original contributor when staff collaborate. The owner can manage the full register under **Jobs & applications → Programme admissions**.

## Participant registration

Participants start at `/signup`. After the introduction and account setup they can save an application draft, submit it, review both platform documents, and accept each version. Returning participants resume at their current step. Role-specific applications, offers and training remain available through the approved dashboard.

Administrators manage the recordings under **Introduction media** and review applicants under **Daily work → Onboarding Management**. Select a status count to open its applicant list. The section includes application counts, searchable records, acceptance evidence, a dated review history and confirmation status. The latest review remarks are visible to the applicant. Existing participants without a platform approval resume onboarding with their saved profile information.

Completing final acceptance starts a two-minute countdown. NICEJOBS approves the participant automatically when it expires and queues their confirmation email. Applicants can close the page, sign back in and resume from the same deadline. Existing manual-review records keep their review history and decision workflow. The optional `NICEJOBS_REGISTRATION_ELIGIBILITY` rules still supply eligibility evidence for reporting.

Configure `RESEND_API_KEY` and `NICEJOBS_AUTH_FROM` for confirmation emails. Approval queues one initial message for the participant. The server retries transient failures, stores the provider receipt and checks delivery when the API key permits. A delivery marked `NEEDS_RECONCILIATION` requires checking Resend's records before any further dispatch. Apply the Prisma migration with `npm --prefix server run db:setup` before starting the updated application. With private R2 welcome media, upload the bundled assets with `npm --prefix server run storage:welcome` and run the existing `npm --prefix server run seed` to update the introduction catalog.

The policy tab lets authorized staff draft and publish either mandatory document. Publication atomically switches the active version. Deactivating the only active version pauses new submissions until a version is activated. Submitted applications keep both versions they originally received. Total applications counts submissions, and incomplete registrations counts accounts still completing the introduction, application or policy steps.

### Onboarding API

All routes below use the portal JWT cookie. Mutations also require the existing browser CSRF token in `X-CSRF-Token` and the matching origin. Participant identity comes from the session. The admin routes use the separate admin session and require Career Hub application-read and management-review permissions.

| Method and route | Purpose |
| --- | --- |
| `GET /api/jobs/onboarding` | Current step, status, revision, answers, eligibility result, reviewer remarks and email status |
| `POST /api/jobs/onboarding/introduction` | Save the signed-in participant’s verified playback or explicit skip |
| `PATCH /api/jobs/onboarding/application` | Save draft answers and the expected revision |
| `POST /api/jobs/onboarding/application` | Validate and submit answers, consent and the expected revision |
| `GET /api/jobs/onboarding/policies` | Retrieve the full versioned documents presented for this application |
| `POST /api/jobs/onboarding/policies/review` | Acknowledge one document key and version at the expected revision |
| `POST /api/jobs/onboarding/policies/accept` | Accept both versions, record eligibility evidence and schedule automatic approval in one transaction |
| `GET /api/jobs/admin/registrations` | Overview and cursor-paginated table with optional `status`, `search` and `after` |
| `GET /api/jobs/admin/registrations/:userId` | Applicant, submission, introduction, both acceptance records, eligibility and paginated audit history |
| `POST /api/jobs/admin/registrations/:userId/eligibility` | Re-evaluate a pending or under-review application using its current revision |
| `GET /api/jobs/admin/registrations/policies` | Active, draft and historical policy versions |
| `POST /api/jobs/admin/registrations/policies` | Create, edit, publish, activate or deactivate a version |
| `POST /api/jobs/admin/registrations/:userId/decision` | Record a decision, revision and applicant-facing remarks |
| `POST /api/jobs/onboarding/confirmation/retry` | Retry an approved participant's outstanding confirmation |
| `POST /api/jobs/admin/registrations/:userId/confirmation/retry` | Retry an outstanding email, or send another confirmation with an explicit `resendRevision` |

Review and acceptance bind to the versions returned by the policies endpoint. For acceptance, send an `acceptedVersions` object containing the selected `participation` and `incentive` version strings alongside `revision`. A stale revision returns HTTP 409. An ordinary retry with a stored provider receipt is a successful no-op. An explicit administrator resend preserves the previous receipt in the audit history and uses a fresh deduplication key. Dashboard access stays active during a resend.

Approval and rejection require their corresponding NICEJOBS management grants. Re-running eligibility requires application-evaluate access. Policy authoring and publication use the Career Hub knowledge-manage and knowledge-publish grants, respectively. Every change is checked on the server.
