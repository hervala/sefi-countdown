import { dueSlot, nextMeet, reminderText } from '../shared/meet';
import { buildIcs } from '../shared/ics';
import { b64urlEncode, PushSubscriptionJSON, sendPush, VapidKeys } from './webpush';

export interface Env {
  SUBS: KVNamespace;
  ASSETS: Fetcher;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  /** Protects the /api/test-push and /api/run-cron admin endpoints. */
  ADMIN_TOKEN?: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

async function subKey(endpoint: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return `sub:${b64urlEncode(h).slice(0, 32)}`;
}

function vapid(env: Env): VapidKeys {
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT || 'mailto:admin@example.com',
  };
}

function isValidSub(s: any): s is PushSubscriptionJSON {
  return (
    s &&
    typeof s.endpoint === 'string' &&
    s.endpoint.startsWith('https://') &&
    s.endpoint.length < 1000 &&
    typeof s.keys?.p256dh === 'string' &&
    typeof s.keys?.auth === 'string'
  );
}

/** Subscriptions are stored in KV metadata so one list() call returns them all. */
async function allSubs(env: Env): Promise<{ key: string; sub: PushSubscriptionJSON }[]> {
  const out: { key: string; sub: PushSubscriptionJSON }[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.SUBS.list<PushSubscriptionJSON>({ prefix: 'sub:', cursor });
    for (const k of page.keys) if (k.metadata) out.push({ key: k.name, sub: k.metadata });
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function broadcast(env: Env, payload: object, ttl: number, topic?: string) {
  const subs = await allSubs(env);
  let sent = 0;
  let removed = 0;
  const failed: number[] = [];
  await Promise.all(
    subs.map(async ({ key, sub }) => {
      try {
        const r = await sendPush(sub, payload, vapid(env), { ttl, topic });
        if (r.expired) {
          await env.SUBS.delete(key);
          removed++;
        } else if (r.status >= 200 && r.status < 300) sent++;
        else failed.push(r.status);
      } catch (e) {
        console.error('push failed', e);
        failed.push(0);
      }
    }),
  );
  console.log(`push: ${subs.length} subs, ${sent} sent, ${removed} removed, failed`, failed);
  return { subscribers: subs.length, sent, removed, failed };
}

async function runCron(env: Env, now: Date, dryRun = false) {
  const due = dueSlot(now);
  if (!due) return { due: null };
  const sentKey = `sent:${due.meet.year}:${due.slot.id}`;
  if (await env.SUBS.get(sentKey)) return { due: due.slot.id, skipped: 'already sent' };
  const msg = reminderText(due.meet, due.slot);
  if (dryRun) return { due: due.slot.id, message: msg, dryRun: true };
  await env.SUBS.put(sentKey, now.toISOString(), { expirationTtl: 30 * 24 * 3600 });
  // Hourly reminders are useless if late, so give them a short TTL.
  const ttl = due.slot.id.startsWith('h') ? 3000 : 6 * 3600;
  const result = await broadcast(env, { ...msg, tag: `sefi-${due.slot.id}` }, ttl, 'sefi');
  return { due: due.slot.id, message: msg, ...result };
}

function isAdmin(req: Request, env: Env): boolean {
  if (!env.ADMIN_TOKEN) return false;
  const token = new URL(req.url).searchParams.get('token');
  return req.headers.get('Authorization') === `Bearer ${env.ADMIN_TOKEN}` || token === env.ADMIN_TOKEN;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    switch (`${req.method} ${url.pathname}`) {
      case 'GET /api/vapid-public-key':
        return json({ key: env.VAPID_PUBLIC_KEY });

      case 'POST /api/subscribe': {
        const sub = await req.json().catch(() => null);
        if (!isValidSub(sub)) return json({ error: 'invalid subscription' }, 400);
        const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
        await env.SUBS.put(await subKey(sub.endpoint), '', { metadata: clean });
        return json({ ok: true });
      }

      case 'POST /api/unsubscribe': {
        const body: any = await req.json().catch(() => null);
        if (typeof body?.endpoint !== 'string') return json({ error: 'missing endpoint' }, 400);
        await env.SUBS.delete(await subKey(body.endpoint));
        return json({ ok: true });
      }

      case 'GET /api/calendar.ics': {
        const m = nextMeet();
        return new Response(buildIcs(m), {
          headers: {
            'Content-Type': 'text/calendar; charset=utf-8',
            'Content-Disposition': `attachment; filename="sefi-christmas-${m.year}.ics"`,
          },
        });
      }

      // GET works too, so you can trigger it by opening
      // /api/test-push?token=<ADMIN_TOKEN> on a phone.
      case 'GET /api/test-push':
      case 'POST /api/test-push': {
        if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
        const m = nextMeet();
        return json(
          await broadcast(env, { title: 'Test from Sefi+Christmas', body: `Next meet: ${m.day}.12. at ${m.venue}`, tag: 'sefi-test' }, 600),
        );
      }

      case 'POST /api/run-cron': {
        // Dry run by default: POST /api/run-cron?now=2027-12-04T11:00:00Z&send=1
        if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
        const now = url.searchParams.get('now') ? new Date(url.searchParams.get('now')!) : new Date();
        return json(await runCron(env, now, url.searchParams.get('send') !== '1'));
      }
    }
    return json({ error: 'not found' }, 404);
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runCron(env, new Date(event.scheduledTime)).then((r) => console.log('cron', JSON.stringify(r))));
  },
} satisfies ExportedHandler<Env>;
