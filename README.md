# Silverstone Station Reports

Monthly power station reporting portal for Silverstone Energy. Data comes from ComAp WebSupervisor; clients sign in to see their stations' reports.

**Status:** ComAp import checked against October 2026 PDFs; Supabase database and email-link sign-in in place. Report pages, review editor, PDF output and scheduled jobs come next.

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
   | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project URL and anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (Sensitive) |
   | `SILVERSTONE_ADMIN_EMAILS` | Comma-separated emails that become Silverstone admins on first sign-in |
   | `SITE_URL` | Public address: `https://silverstone-reports.vercel.app` |
   | `MAINTAINX_API_KEY` | MaintainX REST API key (Sensitive) |

3. Redeploy, sign in at `https://silverstone-reports.vercel.app/login` with an address in `SILVERSTONE_ADMIN_EMAILS`, open `/admin/comap` and click **Run connection test**.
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

## Address

Live at **https://silverstone-reports.vercel.app** (older `station-reports-*.vercel.app` addresses redirect or are retired).
If the address changes: update `SITE_URL` in Vercel, Supabase Auth → URL configuration (site URL and redirect URLs),
and the refresh schedule URL (see `supabase/migrations/0011_new_address.sql`).

## Database

Supabase project in Sydney (`ap-southeast-2`). Schema in `supabase/migrations/`, starting data in `supabase/seed.sql`.
Row-level security: clients see only their own company's stations and published reports; Silverstone staff see everything.

Sign-in is by email link (no passwords). Self sign-up is disabled; Silverstone invites users at `/admin/users`.
Supabase's built-in email only delivers to members of the Supabase organisation, so client invites need a custom SMTP provider (e.g. Resend) set up under Authentication → SMTP.
