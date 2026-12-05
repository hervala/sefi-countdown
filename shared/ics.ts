import { Meet, SLOTS } from './meet';

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function trigger(offsetMs: number): string {
  const mins = Math.round(-offsetMs / 60_000);
  if (mins % (24 * 60) === 0) return `-P${mins / (24 * 60)}D`;
  return `-PT${mins / 60}H`;
}

/** Calendar file for one meet, with the same reminders as the push notifications. */
export function buildIcs(m: Meet, now = new Date()): string {
  const end = new Date(m.start.getTime() + 5 * 3600_000);
  const alarms = SLOTS.flatMap((s) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Sefi+Christmas',
    `TRIGGER:${trigger(s.offsetMs)}`,
    'END:VALARM',
  ]);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//sefi-countdown//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:sefi-christmas-${m.year}@sefi-countdown`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(m.start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:Sefi+Christmas @ ${m.venue}`,
    `LOCATION:${m.venue}`,
    ...alarms,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
