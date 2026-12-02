# Silverstone Station Reports

Monthly power station reporting portal for Silverstone Energy. Data comes from ComAp WebSupervisor; clients sign in to see their stations' reports.

**Status:** step 1, the ComAp connector and connection test. Logins, the database, report pages, PDF output and scheduled jobs come next.

## What's here

| Path | Purpose |
|---|---|
| `src/comap/client.ts` | ComAp WebSupervisor API v1.1 client: sign-in, units, values, history, comments |
| `src/comap/discover.ts` | Connection test and signal discovery (maps kW, kWh, fuel and run hours per controller) |
| `app/admin/comap` | Password-protected page that runs the connection test |
| `scripts/comap-discover.ts` | The same test from the command line (`npm run comap:discover`) |
| `station-reports.html` | Clickable design prototype |
| `test/` | Unit tests (`npm test`) |

## Deploy to Vercel

1. Import this GitHub repo in Vercel (framework: Next.js, no build settings to change).
2. In **Project → Settings → Environment Variables**, add these values. Mark the secret ones as **Sensitive**.

   | Name | Value |
   |---|---|
   | `COMAP_KEY` | Comap-Key: WebSupervisor developer portal → Profile |
   | `COMAP_CLIENT_ID` | Application registration client ID (ComAp Cloud Identity) |
   | `COMAP_SECRET` | Application secret |
   | `COMAP_LOGIN_ID` | WebSupervisor user name that can see all Silverstone units |
   | `ADMIN_USER` / `ADMIN_PASSWORD` | Temporary sign-in for the admin pages, until proper logins are built |

3. Redeploy, open `https://<your-project>.vercel.app/admin/comap`, sign in with `ADMIN_USER` / `ADMIN_PASSWORD`, and click **Run connection test**.
4. Click **Download results (JSON)** and send the file back. It lists unit names and signal names only, never credentials.

## How the ComAp API is called

1. `POST https://api.websupervisor.net/identity/application/authenticate` with header `Comap-Key` and body `{ clientId, secret }` returns a bearer token, valid for about 1 hour.
2. `GET https://api.websupervisor.net/v1.1/{loginId}/units/...` with headers `Comap-Key` and `Authorization: Bearer <token>`.
   History takes `from` / `to` as `MM/DD/YYYY` plus a comma-separated `valueGuids`.

The client secret is valid for 2 years. Put a renewal reminder in the calendar.

## Local development

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm test
```

```bash
npm run dev
```
