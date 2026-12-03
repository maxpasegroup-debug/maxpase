# Nice Jobs

Nice Jobs is a workforce portal for participants and staff. The Next.js frontend lives in `client/` and the Express server in `server/`. PostgreSQL stores accounts, sessions, workforce records, and practice resource metadata. The server stores uploaded practice videos, introduction media, and other resource files in a private Cloudflare R2 bucket and checks access before serving them.

## Run locally

Use Node.js 24 and npm. On a fresh checkout, copy [the environment template](server/.env.example) to `server/.env`, configure the authentication secrets, and point `DATABASE_URL` at a new local PostgreSQL database. To start PostgreSQL on your machine with the project's launcher, follow the [local setup guide](client/README.md#run-locally).

Run these commands from the repository root to initialize the new database and start the web app.

```sh
npm --prefix server ci
npm --prefix server run db:setup
npm --prefix server run seed
npm --prefix client run dev
```

Participants can [sign in locally](http://localhost:3000/sites/jobs/login). Staff can [open the local admin gateway](http://localhost:3000/sites/jobs/admin) with an authorized account. Configure the [private R2 bucket](client/README.md#database-and-private-file-storage) to enable uploads and media playback.

## Railway build and runtime

Use the repository root as the Railway service's build directory. [railpack.json](railpack.json) installs dependencies from `server/package-lock.json`, builds the client, and starts the Express server. To reproduce those steps locally with production runtime settings, run these commands from the repository root.

```sh
npm --prefix server ci --include=dev --no-audit --no-fund
npm --prefix server run build
npm --prefix server start
```

Select the intended repository and release branch when connecting the Railway service. Set `APP_ORIGIN` to its exact public HTTPS origin so the generated Railway hostname accepts sign-ins and email links open on the same deployment.

[railway.json](railway.json) configures the pre-deploy command to apply pending migrations and seed the foundation records against the service's PostgreSQL database. The seed creates the product record required by readiness on a fresh installation.

The production server listens on `PORT`, which defaults to `3001`. Railway checks `/api/ready` before routing traffic to a new release. It checks PostgreSQL, authentication settings, and the configured private bucket. For a launch with private files temporarily unavailable, see the [R2 setup options](client/README.md#database-and-private-file-storage). The image includes Chromium and Noto fonts for offer PDFs and runs the web server as the `node` user.
