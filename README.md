# Car Management System

[Open the live dashboard on Vercel](https://car-management-system-teal.vercel.app/) · [API health](https://car-management-system-teal.vercel.app/api/health)

A vehicle inventory dashboard and REST API. Browse, filter, and sort cars; see specifications, photos, and record activity; and sign in to manage inventory. A single NestJS application serves both the browser interface and the API. PostgreSQL stores the data.

## What you can do

| Access | Dashboard features |
| --- | --- |
| Guest | Browse inventory, search by make/model/color, filter by status and fuel, sort and paginate, and open vehicle details and galleries. |
| Signed-in user | Add and edit vehicles, upload photos, and set or delete cover photos. |
| Admin | Everything above, plus deleting vehicles. The API enforces this role, not just the interface. |

The overview shows the total number of **matching vehicles**. Available vehicles and listed value are calculated **for the current page**. Record activity uses the actual created and last-updated timestamps; it is not an audit log or a service history. Light and dark themes follow the OS by default, and the toggle remembers a browser-local preference.

## Run it locally

**You need:** Git, Node.js 22 (see [`.nvmrc`](.nvmrc)), npm, and PostgreSQL. Docker Desktop is the simplest way to run PostgreSQL on Windows.

1. Clone the repository and start the database:

   ```sh
   git clone https://github.com/KobiTalha/car-management-system.git
   cd car-management-system
   docker compose up -d db
   ```

   You can use an existing PostgreSQL server instead. Create an empty database and set the connection values in `.env`.

2. Create `.env` from `.env.example`. In PowerShell run `Copy-Item .env.example .env`. On macOS or Linux run `cp .env.example .env`.
3. Install dependencies and start the app:

   ```sh
   npm install
   npm run start:dev
   ```

4. Open [the dashboard](http://localhost:3000/). To check the database connection, open [API health](http://localhost:3000/api/health). [Swagger](http://localhost:3000/api/docs) lets you explore the API when enabled.

The development configuration can create the schema and seed sample records. The **Admin** and **User** demo buttons are intended for a development database with seed data, not for production. Do not enable demo seeding in production. To run the API and PostgreSQL together in containers, use `docker compose up --build`.

## Architecture

- **Frontend:** `public/index.html`, `public/dashboard.css`, and `public/dashboard.js`. No separate frontend build or runtime.
- **Backend:** NestJS 11, TypeScript, and TypeORM. `src/cars/` handles inventory and photos; `src/auth/` handles JWT authentication and refresh-token rotation; `src/health/` checks database readiness.
- **Data:** PostgreSQL tables for cars, photos, users, and refresh tokens. VIN is unique; inventory queries run in PostgreSQL.
- **Deployment:** `api/index.ts` wraps the NestJS server for Vercel. `vercel.json` routes both the dashboard and API to it. Docker and nginx configurations are included for a self-hosted setup.

## API reference

| Method | Route | Access and purpose |
| --- | --- | --- |
| GET | `/api/health` | Public; database readiness |
| GET | `/api/cars`, `/api/cars/:id` | Public; list or inspect vehicles |
| POST, PATCH | `/api/cars`, `/api/cars/:id` | Signed in; create or edit a vehicle |
| DELETE | `/api/cars/:id` | Admin; delete a vehicle |
| GET, POST | `/api/cars/:id/photos` | Public list; signed-in upload, multipart field `files` |
| PATCH | `/api/cars/:id/photos/:photoId/primary` | Signed in; set the cover photo |
| DELETE | `/api/cars/:id/photos/:photoId` | Signed in; delete a photo |
| POST | `/api/auth/register`, `/api/auth/login` | Public; get access and refresh tokens |
| POST | `/api/auth/refresh`, `/api/auth/logout` | Rotate or revoke a refresh token |
| GET | `/api/auth/me` | Signed in; current user |

Example inventory query:

```text
GET /api/cars?make=Toyota&maxPrice=20000&sort=-price&page=1&limit=12
```

Supported filters: `search`, `make`, `status`, `fuelType`, `minPrice`, and `maxPrice`. Sort by `price`, `year`, `mileage`, or `createdAt`; prefix with `-` for descending order. Responses include `data`, `total`, `page`, `limit`, and `totalPages`. Status values are `available`, `reserved`, `sold`, and `in_maintenance`. Fuel values are `petrol`, `diesel`, `electric`, `hybrid`, and `cng`.

Use `Authorization: Bearer <accessToken>` for protected requests. Access tokens default to 15 minutes; refresh tokens default to seven days and rotate on use. The API returns validation errors as `400`, a duplicate VIN as `409`, and role failures as `403`. Use the response’s `x-request-id` to correlate server logs.

## Configure and deploy

See [`.env.example`](.env.example) for local defaults. Never commit real credentials or JWT secrets.

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` / `POSTGRES_URL` or `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection |
| `JWT_SECRET` | Signing secret; production requires a non-default value of at least 32 characters |
| `DB_SYNCHRONIZE`, `DB_SEED` | Local convenience switches; keep both off in production |
| `CORS_ORIGIN`, `SWAGGER_ENABLED` | Allowed browser origins and optional API docs |
| `PORT`, `UPLOAD_DIR`, `THROTTLE_LIMIT` | Port, local photo directory, and global request limit |
| `JWT_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_DAYS` | Token lifetimes |

**Vercel:** Import this repository into a Vercel project. Keep the root at the repository root and use the checked-in build settings. Configure production PostgreSQL and a production JWT secret in Vercel, and apply migrations to the intended database before deploying. Run `npm run migration:run` from a trusted development or CI environment configured for that database. Confirm `/api/health` returns status `ok` before using the dashboard.

**Photo storage:** Local or persistent self-hosted storage supports JPEG, PNG, WebP, and GIF, with a limit of five files per upload and 5 MB per file. A cover photo is selected automatically on the first upload. Vercel’s serverless filesystem is not persistent; use a durable object store before relying on uploads there. The hosted dashboard and database do not require photo uploads to work.

**Self-hosting:** Configure production variables in `.env`, then use `docker compose -f docker-compose.prod.yml` to start PostgreSQL, run migrations through the API service, and bring up the API/nginx stack. Use HTTPS for a public deployment.

## Verify a change

```sh
npm run build
npm test -- --runInBand
```

- **Dashboard browser smoke test:** Install Python Playwright with `python -m pip install playwright`, install Chromium with `python -m playwright install chromium`, then run `python test/dashboard-smoke.py`. The test uses a local fixture, so it does not need production access or make changes to live inventory.
- **Database integration tests:** Set up a **disposable** PostgreSQL database before running `npm run test:e2e`. The suite can truncate and reseed its tables. Never point it at a shared or production database.
- **Deployment check:** Open the [live dashboard](https://car-management-system-teal.vercel.app/) and [API health](https://car-management-system-teal.vercel.app/api/health), then try a read-only search and vehicle detail.

The redesigned dashboard takes inspiration from [OdoDash](https://github.com/moshiur-hridoy/OdoDash) for its quiet vehicle-focused layout and compact controls. Its markup, styling, and interactions were implemented for this repository; OdoDash itself is not bundled.
