# Changelog

The version shows in the site footer (from `package.json`), e.g. 1.6 or 1.6.2. Bump the minor number for each release of new
features (1.4 → 1.5) and the patch number for fixes only (1.6 → 1.6.1).

## 2.5 — 11 December 2026
Checked against the manual November reports for Garden Well, Rosemont and the Paste Plant:
- A set that was stopped and sent no data (run-hours counter the same either side) now counts as 0 kW instead of
  a data gap, so site P95, minimum and averages use the whole month and Data checks no longer list stopped sets
- Month on month uses last month's stored days when every day was fetched, even with small gaps
- The refresh job can back-fill an earlier month (?from=YYYY-MM-DD, up to 120 days back), used for October 2026
- Garden Well fuel now from the controller meters (matches the manual report: 293,467 L, 4.00 kWh/L)

## 2.4 — 10 December 2026
Station map:
- Map of stations on the admin home page (all stations) and the client portal (the client's own stations), with a
  street / satellite switch. Pins are green (data in the last 45 min), amber (up to 3 h) or grey (none); clicking a pin
  shows the site load, last data time and a link to the month-to-date page. Stations at the same site share a pin
- GPS latitude / longitude on each station's admin page (paste "lat, long" from Google Maps to fill both)
- Initial mine-level locations from public sources; Comet, Garden Well, Paste Plant, Rosemont, Mt Morgan Village and
  Turnberry left blank (listed under the admin map)

## 2.3 — 9 December 2026
Monitoring and refresh:
- Warning banner on every admin page when data refreshes are failing or stopped, the MaintainX sync fails or is
  late, or a station has sent no data for 3 hours; /api/health (200 ok / 503 problem) for an uptime monitor
- Clients see a notice on the month-to-date page when its data is more than an hour old
- Watchdog (every 5 min) marks refresh and MaintainX runs that Vercel stopped part-way as timed out
- Only one refresh at a time (scheduled and manual share a lease); a day is never replaced by an older fetch
- ComAp: 20 s timeout per request, retry waits capped at 30 s, a run stops starting new days after 200 s and gives
  up after 6 failures in a row (an outage no longer burns every run's full time limit)
- Refused cron calls are no longer logged; logs older than 60 days (refresh), 180 days (MaintainX) and 14 days
  (scheduler) are purged daily
Section 07:
- Clients read reports through a database view that leaves out actions and recommendations until Silverstone
  approves them (previously hidden on the page but still sent)

## 2.2 — 9 December 2026
Report accuracy (from the code review):
- Counter totals add up each hourly step instead of end minus start: a counter that goes backwards (controller
  restart, reset or swap) no longer loses energy or goes negative; impossible steps (more than the set could do in
  the time, allowing catch-up after ComAp logging stalls) are left out; a meter with mostly impossible steps is
  treated as unreliable (fuel left blank rather than a made-up figure)
- A missing first or last day, or a set added part-way, no longer zeroes the month: stretches outside the counter
  readings are filled from 1-minute telemetry (metered fuel in proportion); a stopped set with no counter changes reads 0
- Estimated fuel is scaled up for telemetry gaps
- Fleet efficiency and emissions intensity cover only sets with fuel figures; sets without are named on the report
- Fleet % of prime weighted by each set's rating; site minimum, P95 and daily averages ignore minutes where a set has
  no data (peak still uses every minute); minimum site load is the lowest steady 10-minute average
- Fuel curves: duplicate load points merged, and a running set never burns less than 3% of the curve's top L/h
- A day only counts as complete when every set has ≥95% of its minutes; days with gaps are retried (every 2 hours)
  for a week, then reported as gaps. Review page shows a Data checks panel (gaps, counter issues, missing fuel)
MaintainX:
- Hours sync skips a set if MaintainX's last reading can't be read (never sends blind); meter readings aren't
  re-posted after a server error, so no duplicates

## 2.1.1 — 8 December 2026
- Work order view is now a brief description of the works: work description, checks passed/failed, readings,
  the technician's recommendations, parts and comments. No photos or full checklist (open it in MaintainX for those)

## 2.1 — 8 December 2026
- Admin → MaintainX: work orders and service reports for linked generators (updated in the last 30 days, plus all open),
  filter by station, status and text; click a row to see the full service report (procedure answers grouped by heading,
  photos, parts used, technician, comments) with a link to open it in MaintainX
- Flags procedure meter fields linked to the wrong kind of meter (e.g. a Kilowatt reading writing to an Hours meter)

## 2.0 — 8 December 2026
- MaintainX (REST API): generators linked to MaintainX assets and hours meters (57 assets and 43 meters matched by GE number)
- Monthly report section 06 pre-filled from MaintainX work orders completed in the month
  (preventive → Scheduled maintenance; reactive/other → Unplanned maintenance & faults); editor button to refresh
- Admin → MaintainX: edit links, compare MaintainX hours with ComAp, turn hours sync on per set, send now
- Daily 00:20 AWST engine-hours sync to MaintainX for sets with sync on (never lower than MaintainX's last reading)

## 1.9.4 — 7 December 2026
- Users: people active in the last 5 minutes show their name in green with an Online tag; "Last active" column

## 1.9.3 — 3 December 2026
- New address https://silverstone-reports.vercel.app: site URL, sign-in links, invites and the 15-minute refresh updated

## 1.9.2 — 3 December 2026
- Section headings 14 → 16 px so Michroma's round letters (S, O) no longer look larger than the rest

## 1.9.1 — 3 December 2026
- Fuel dropdown lists ECU and every fuel curve by name (station editor and Fuel curves page; the latter saves on change)

## 1.9 — 3 December 2026
- Admin → Fuel curves: add and edit curves (L/h or kWh/L at % of prime) with their source; assign a curve to
  any generators in bulk, or set them back to ECU
- Each generator has its own fuel curve; station editor shows Fuel = ECU or Estimate (fuel curve) with a curve picker
- Fuel correction factor (Fuel ×) removed: sets either report ECU fuel used or are estimated from a curve
- All 1,278 kVA HRYW-1275 sets (Garden Well, Rosemont, Kathleen Valley, Comet) estimated from SS-STD-SPEC-005

## 1.8 — 3 December 2026
- Fuel for sets without fuel metering is estimated from each minute's load using the model's fuel curve,
  and labelled "Estimated Value" on dashboards and reports (efficiency and emissions too)
- Fuel curves per generator model; HRYW-1275 D5/6 from SS-STD-SPEC-005 (L/h at 25/50/75/100% PRP, 50 Hz)
- Station editor: per-generator Fuel = Meter or Estimate from load
- Kathleen Valley set to estimated fuel; sets rated 1,278 kVA PRP per SS-STD-SPEC-005

## 1.7.4 — 3 December 2026
- Portal: shorter "No reports published yet." message

## 1.7.3 — 3 December 2026
- Clients see all their stations and month-to-date data, whether or not the station's monthly report is set up
  ("Active" now only controls monthly reports)
- Stations without kVA ratings show "Rating not set" instead of load percentages

## 1.7.2 — 3 December 2026
- Sign-in links open a "Sign in" button page and only sign in when it is pressed, so email security scanners
  (Gmail, Outlook) can't use up the one-time link

## 1.7.1 — 2 December 2026
- Users: people are added even when the invite email can't be sent
- Users: "Get sign-in link" creates a one-time link to pass on by Teams, SMS or email (no email sent)

## 1.7 — 2 December 2026
- Monthly reports: create a draft for any station and month from the stored data (sections 01–07, as the issued PDFs)
- Draft key points written from the figures; open actions and recommendations carried forward from last month
- Silverstone review editor: document control, availability, key points, commentary, HSE statistics, O&M/HSE items,
  actions and recommendations; approve Actions & Recommendations; publish or unpublish
- Report page laid out for A4: Download PDF (browser "Save as PDF"); clients see published reports in the portal,
  with section 07 hidden until approved
- Refresh fetches up to 70 days per run so history loads faster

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
