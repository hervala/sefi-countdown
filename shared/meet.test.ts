import { describe, expect, it } from 'vitest';
import { dueSlot, meetForYear, nextMeet, phase, SLOTS } from './meet';

describe('meetForYear', () => {
  const table: [number, number, string][] = [
    [2024, 7, 'Onepit'],
    [2025, 13, 'Onepit'], // 6.12 is Saturday -> moved
    [2026, 5, 'Pikkulintu'],
    [2027, 4, 'Onepit'],
    [2028, 2, 'Onepit'],
    [2029, 1, 'Onepit'],
    [2030, 7, 'Onepit'],
    [2031, 13, 'Onepit'], // moved
    [2037, 5, 'Pikkulintu'],
  ];
  it.each(table)('%i -> %i.12 at %s', (year, day, venue) => {
    const m = meetForYear(year);
    expect(m.day).toBe(day);
    expect(m.venue).toBe(venue);
    expect(m.start.toISOString()).toBe(
      `${year}-12-${String(day).padStart(2, '0')}T16:00:00.000Z`,
    );
  });

  it('is always a Saturday and never 6.12', () => {
    for (let y = 2000; y < 2100; y++) {
      const m = meetForYear(y);
      expect(m.start.getUTCDay()).toBe(6);
      expect(m.day).not.toBe(6);
    }
  });
});

describe('nextMeet', () => {
  it('stays on this year until midnight Helsinki on meet day', () => {
    expect(nextMeet(new Date('2026-12-05T15:59:00Z')).year).toBe(2026); // 17:59
    expect(nextMeet(new Date('2026-12-05T16:00:00Z')).year).toBe(2026); // 18:00
    expect(nextMeet(new Date('2026-12-05T21:59:00Z')).year).toBe(2026); // 23:59
    expect(nextMeet(new Date('2026-12-05T22:00:00Z')).year).toBe(2027); // 00:00
  });
  it('rolls into next year after the meet', () => {
    expect(nextMeet(new Date('2026-12-31T12:00:00Z')).day).toBe(4);
    expect(nextMeet(new Date('2027-01-15T12:00:00Z')).year).toBe(2027);
  });
});

describe('phase', () => {
  const m = meetForYear(2026);
  it('detects upcoming / today / ongoing', () => {
    expect(phase(m, new Date('2026-12-04T21:59:00Z'))).toBe('upcoming'); // 23:59 Fri
    expect(phase(m, new Date('2026-12-04T22:00:00Z'))).toBe('today'); // 00:00 Sat
    expect(phase(m, new Date('2026-12-05T16:00:00Z'))).toBe('ongoing');
  });
});

describe('dueSlot', () => {
  it('fires each slot exactly once in a full simulated year', () => {
    const counts: Record<string, number> = {};
    // every hour on the hour from 1 Jan 2027 to 31 Dec 2027
    for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 3600_000) {
      const due = dueSlot(new Date(t));
      if (due) counts[due.slot.id] = (counts[due.slot.id] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(SLOTS.map((s) => s.id).sort());
    for (const id of Object.keys(counts)) expect(counts[id]).toBe(1);
  });

  it('fires at the right Helsinki times for 2027 (meet 4.12)', () => {
    expect(dueSlot(new Date('2027-11-27T16:00:00Z'))?.slot.id).toBe('week'); // Sat 18:00
    expect(dueSlot(new Date('2027-12-03T16:00:00Z'))?.slot.id).toBe('day'); // Fri 18:00
    expect(dueSlot(new Date('2027-12-04T11:00:00Z'))?.slot.id).toBe('h5'); // 13:00
    expect(dueSlot(new Date('2027-12-04T15:00:00Z'))?.slot.id).toBe('h1'); // 17:00
    expect(dueSlot(new Date('2027-12-04T15:30:00Z'))?.slot.id).toBe('h1'); // late cron run
    expect(dueSlot(new Date('2027-12-04T16:00:00Z'))).toBeNull(); // 18:00 itself
    expect(dueSlot(new Date('2027-12-04T10:00:00Z'))).toBeNull(); // 12:00
  });
});
