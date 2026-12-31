# XiAV external uptime monitor

This Worker runs independently of the XiAV Vercel deployment and checks
`https://xiav.business/api/platform-health` every five minutes.

## Resources

- Worker: `xiav-platform-uptime`
- D1 database: `xiav-platform-uptime`
- D1 binding: `DB`
- Cron: `*/5 * * * *`
- Public read-only summary: `https://xiav-platform-uptime.khivanug.workers.dev/summary`

The database stores only probe timestamps, success/failure, response duration,
HTTP status and a short failure code. It does not store visitor information,
credentials, response bodies or application data. Records older than 30 days
are removed by scheduled runs.

The summary endpoint exposes aggregate service-health measurements only.
The Worker never writes into the XiAV production Supabase database.

Availability is an estimate based on five-minute probes. Short outages between
probes may be missed; a missing or stale latest check is reported as unknown.
