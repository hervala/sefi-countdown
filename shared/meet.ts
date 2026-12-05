// Sefi+Christmas date rules, shared by the app and the reminder Worker.
//
// Rule: first Saturday of December at 18:00 Finnish time.
// If that Saturday is 6 December (Finnish Independence Day), the meet moves
// one week later. If the meet is on 5 December the venue is Pikkulintu,
// otherwise Onepit.

export type Venue = 'Pikkulintu' | 'Onepit';

export interface Meet {
  /** Start of the meet as an absolute instant. */
  start: Date;
  venue: Venue;
  year: number;
  /** Day of December (1..13). */
  day: number;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** 18:00 Helsinki in December is always 16:00 UTC (EET, UTC+2, no DST). */
const MEET_HOUR_UTC = 16;

export function meetForYear(year: number): Meet {
  const dow = new Date(Date.UTC(year, 11, 1)).getUTCDay(); // 0 = Sun .. 6 = Sat
  let day = 1 + ((6 - dow + 7) % 7); // first Saturday of December
  if (day === 6) day += 7; // Independence Day -> next Saturday
  const venue: Venue = day === 5 ? 'Pikkulintu' : 'Onepit';
  const start = new Date(Date.UTC(year, 11, day, MEET_HOUR_UTC, 0, 0));
  return { start, venue, year, day };
}

/** The meet counts as current until midnight Helsinki time on its day. */
export function meetEnd(m: Meet): Date {
  return new Date(m.start.getTime() + 6 * HOUR);
}

export function nextMeet(now: Date = new Date()): Meet {
  const m = meetForYear(now.getUTCFullYear());
  return now < meetEnd(m) ? m : meetForYear(now.getUTCFullYear() + 1);
}

export type MeetPhase = 'upcoming' | 'today' | 'ongoing';

export function phase(m: Meet, now: Date): MeetPhase {
  if (now >= m.start) return 'ongoing';
  // Same Helsinki calendar day: meet day starts at 00:00 Helsinki = start - 18h
  if (now.getTime() >= m.start.getTime() - 18 * HOUR) return 'today';
  return 'upcoming';
}

// ---- Reminders ----------------------------------------------------------

export interface Slot {
  id: string;
  offsetMs: number;
}

export const SLOTS: Slot[] = [
  { id: 'week', offsetMs: -7 * DAY },
  { id: 'day', offsetMs: -1 * DAY },
  ...[5, 4, 3, 2, 1].map((h) => ({ id: `h${h}`, offsetMs: -h * HOUR })),
];

/** Returns the reminder due at `now` (within the past 59 minutes), if any. */
export function dueSlot(now: Date): { meet: Meet; slot: Slot } | null {
  const meet = nextMeet(now);
  for (const slot of SLOTS) {
    const t = meet.start.getTime() + slot.offsetMs;
    const diff = now.getTime() - t;
    if (diff >= 0 && diff < 59 * 60_000) return { meet, slot };
  }
  return null;
}

export function formatDate(m: Meet): string {
  return `Saturday ${m.day}.12.${m.year}`;
}

export function reminderText(meet: Meet, slot: Slot): { title: string; body: string } {
  const when = `${formatDate(meet)} at 18:00`;
  switch (slot.id) {
    case 'week':
      return { title: 'Sefi+Christmas in one week!', body: `${when} at ${meet.venue}` };
    case 'day':
      return { title: 'Sefi+Christmas is tomorrow!', body: `18:00 at ${meet.venue}` };
    case 'h1':
      return { title: '1 hour to Sefi+Christmas', body: `See you at ${meet.venue} at 18:00!` };
    default: {
      const h = slot.id.slice(1);
      return { title: `${h} hours to Sefi+Christmas`, body: `Tonight 18:00 at ${meet.venue}` };
    }
  }
}
