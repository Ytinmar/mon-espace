import { fromMinutes, toMinutes } from './dates';

export interface Busy {
  start: number; // minutes depuis minuit
  end: number;
}

export interface Slot {
  start: string; // HH:mm
  end: string;
  minutes: number;
}

/**
 * Créneaux libres d'une journée, entre dayStart et dayEnd, d'au moins `minLength` minutes.
 * `notBefore` (minutes) permet d'ignorer le passé pour aujourd'hui.
 */
export function freeSlots(
  busy: Busy[],
  dayStart: string,
  dayEnd: string,
  minLength: number,
  notBefore = 0,
): Slot[] {
  const startMin = Math.max(toMinutes(dayStart), roundUp(notBefore, 15));
  const endMin = toMinutes(dayEnd);
  const sorted = busy
    .filter((b) => b.end > startMin && b.start < endMin)
    .sort((a, b) => a.start - b.start);
  const slots: Slot[] = [];
  let cursor = startMin;
  for (const b of sorted) {
    if (b.start - cursor >= minLength) push(cursor, b.start);
    cursor = Math.max(cursor, b.end);
  }
  if (endMin - cursor >= minLength) push(cursor, endMin);
  return slots;

  function push(s: number, e: number) {
    slots.push({ start: fromMinutes(s), end: fromMinutes(e), minutes: e - s });
  }
}

function roundUp(n: number, step: number) {
  return Math.ceil(n / step) * step;
}
