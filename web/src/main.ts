import './style.css';
import { formatDate, nextMeet, phase } from '../../shared/meet';

// ?now=2026-12-05T15:00:00Z fakes the clock, for testing the different states.
const fakeNow = new URLSearchParams(location.search).get('now');
const clockOffset = fakeNow ? new Date(fakeNow).getTime() - Date.now() : 0;
const now = () => new Date(Date.now() + clockOffset);

const $ = (id: string) => document.getElementById(id)!;
const pad = (n: number) => String(n).padStart(2, '0');

function render() {
  const t = now();
  const m = nextMeet(t);
  const p = phase(m, t);
  $('venue').textContent = m.venue;
  $('when').textContent = `${formatDate(m)} at 18:00 (Finnish time)`;
  document.body.dataset.venue = m.venue.toLowerCase();

  const ms = Math.max(0, m.start.getTime() - t.getTime());
  const total = Math.floor(ms / 1000);
  $('d').textContent = String(Math.floor(total / 86400));
  $('h').textContent = pad(Math.floor((total % 86400) / 3600));
  $('m').textContent = pad(Math.floor((total % 3600) / 60));
  $('s').textContent = pad(total % 60);

  const status = $('status');
  $('countdown').hidden = p === 'ongoing';
  if (p === 'ongoing') {
    status.hidden = false;
    status.textContent = `It's on now at ${m.venue}! 🎄`;
  } else if (p === 'today') {
    status.hidden = false;
    status.textContent = 'Tonight! ✨';
  } else {
    status.hidden = true;
  }
}

render();
setInterval(render, 1000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && render());

// ---- Install + push reminders -----------------------------------------

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone =
  matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function urlB64ToUint8Array(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function showState(on: boolean, msg?: string) {
  const btn = $('remind') as HTMLButtonElement;
  const state = $('remind-state');
  btn.hidden = false;
  btn.disabled = false;
  btn.textContent = on ? 'Turn reminders off' : 'Enable reminders';
  btn.className = on ? 'secondary' : 'primary';
  state.hidden = !(on || msg);
  state.textContent = msg ?? '🔔 Reminders are on for this phone.';
}

async function setup() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('/sw.js');

  if (isIOS && !isStandalone) {
    $('install-hint').hidden = false;
    return;
  }
  if (!pushSupported) {
    showState(false, 'This browser cannot show reminders. Use "Add to calendar" instead.');
    ($('remind') as HTMLButtonElement).hidden = true;
    return;
  }

  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // Re-register in case the server lost it; cheap and idempotent.
    fetch('/api/subscribe', { method: 'POST', body: JSON.stringify(sub) }).catch(() => {});
  }
  showState(!!sub);

  $('remind').addEventListener('click', async () => {
    const btn = $('remind') as HTMLButtonElement;
    btn.disabled = true;
    try {
      sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch('/api/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
        sub = null;
        showState(false);
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        showState(false, 'Notifications are blocked. Allow them in your phone settings for this app.');
        return;
      }
      const { key } = await (await fetch('/api/vapid-public-key')).json();
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8Array(key) as BufferSource,
      });
      const res = await fetch('/api/subscribe', { method: 'POST', body: JSON.stringify(sub) });
      if (!res.ok) throw new Error(`subscribe ${res.status}`);
      showState(true);
    } catch (e) {
      console.error(e);
      showState(!!sub, 'Something went wrong. Try again in a moment.');
    }
  });
}

setup().catch(console.error);
