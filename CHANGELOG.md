# Changelog

The version shows in the site footer (from `package.json`), e.g. 1.6 or 1.6.2. Bump the minor number for each release of new
features (1.4 → 1.5) and the patch number for fixes only (1.6 → 1.6.1).

## 1.6.3 — 2 December 2026
- Live status alarms: list each alarm's reason; active alarms in bold, cleared alarms in normal text

## 1.6.2 — 2 December 2026
- Footer shows the full version including fix releases (e.g. 1.6.2)

## 1.6.1 — 2 December 2026
- Reuse the ComAp sign-in token for its full hour and share one sign-in between concurrent requests
  (previously every request, including the live panel each minute, signed in again)

## 1.6 — 2 December 2026
- Stations list: edit station name, client and site number in place
- Clients: rename client companies

## 1.5 — 2 December 2026
- 12 more WebSupervisor sites added as drafts: King of the Hill, Comet, United North, Main Pit, Camp, Mt Morgan Village,
  Mt Marion North Pit, Centrals, Box Cut, Turnberry, Kathleen Valley, St Ives (Carlindi generators mapped too)
- Data is collected for draft stations, so history is ready when they go live
- Station editor: "Fill kVA from ComAp" reads each controller's Nominal Power

## 1.4 — 2 December 2026
- Stations admin: add and edit stations, clients, EN numbers, benchmarks and each generator's ComAp unit, kVA, role and fuel correction
- Rosemont, Groundrush and Griffin Pit added; Carlindi as a draft
- Version number in the footer

## 1.3
- Month-to-date station dashboard with live status, comparison with last month and daily chart
- Data stored per day and refreshed every 15 minutes (Supabase schedule), with a run log

## 1.2
- Email-link sign-in (Supabase + Resend), Silverstone and client access, users admin, client portal

## 1.1
- Monthly import and calculations from ComAp history, checked against the October 2026 Garden Well and Paste Plant reports

## 1.0
- ComAp WebSupervisor connector and connection test; design prototype
