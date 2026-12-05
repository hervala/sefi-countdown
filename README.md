# Sefi+Christmas countdown

Installable web app (PWA) that counts down to the next Sefi+Christmas and sends
push reminders: 1 week before, 1 day before, and hourly 13:00–17:00 on the day.

**Rules:** first Saturday of December, 18:00 Finnish time. If that Saturday is
6.12 (Independence Day) it moves to the next Saturday. On 5.12 the venue is
Pikkulintu, otherwise Onepit. Logic lives in `shared/meet.ts`.

Runs entirely on one Cloudflare Worker (free plan): the Worker serves the built
app as static files and handles `/api/*` plus an hourly cron for reminders.

## Layout

| Path | What |
| --- | --- |
| `shared/meet.ts` | Date + venue rules, reminder slots and texts |
| `shared/ics.ts` | Calendar file with the same reminders |
| `web/` | The app (Vite + TypeScript), manifest, service worker, icons |
| `worker/index.ts` | API, hourly cron, sending reminders |
| `worker/webpush.ts` | Web Push (VAPID + aes128gcm) on WebCrypto, no dependencies |
| `wrangler.jsonc` | Cloudflare config (assets, cron, KV storage) |

## Deploy from a phone (Cloudflare dashboard + GitHub)

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository**
   → connect GitHub and pick this repo.
2. Build settings: build command `npm run build`, deploy command `npx wrangler deploy`
   (root directory: repo root). Deploy. The KV storage is created automatically.
3. Worker → **Settings → Variables and Secrets** → add as **Secret**:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:you@example.com`),
   `ADMIN_TOKEN` (any long random string). Redeploy (Deployments → Retry/redeploy).
4. Open `https://sefi-countdown.<your-subdomain>.workers.dev` on your phone.

Every push to `main` redeploys automatically.

## Deploy from a laptop

```sh
npm install
npx wrangler login
npx wrangler secret put VAPID_PUBLIC_KEY   # repeat for the other three
npm run deploy
```

Generate new push keys any time with `npx web-push generate-vapid-keys`
(changing them means everyone has to tap "Enable reminders" again).

## Test

```sh
npm test            # date rules, a simulated year of reminders, push crypto
npm run preview     # local Worker at http://localhost:8787 (needs .dev.vars)
```

- Fake the clock in the app: `/?now=2026-12-05T15:00:00Z`
- Send a test notification to everyone subscribed (or just open `https://<app>/api/test-push?token=<ADMIN_TOKEN>` on a phone):
  `curl -X POST https://<app>/api/test-push -H "Authorization: Bearer <ADMIN_TOKEN>"`
- Dry-run the cron for a given time:
  `curl -X POST "https://<app>/api/run-cron?now=2027-12-04T11:00:00Z" -H "Authorization: Bearer <ADMIN_TOKEN>"`
  (add `&send=1` to really send)

## iPhone notes

Reminders need iOS 16.4+, and the app must be added to the Home Screen
(Share → Add to Home Screen) and opened from the icon before tapping
"Enable reminders".

## Limits

Free plan: up to ~50 subscribers per reminder run (Cloudflare's per-run
subrequest limit) and 10 ms CPU per run. Fine for a friend group.
