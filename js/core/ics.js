// Calendar file (.ics): one weekly recurring "Study block" per planned weekday, with a 10 minute alarm.
// The reliable reminder path, since a static site cannot send push messages.

import { addDays, weekday } from './util.js';

const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const stamp = (date, time) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;

export function buildIcs(s, { from, url = '' } = {}) {
  const start = s.startDate && s.startDate > from ? s.startDate : from;
  const until = (s.deadline || addDays(start, 200)).replace(/-/g, '') + 'T235959';
  const time = /^\d{2}:\d{2}$/.test(s.blockStart || '') ? s.blockStart : '18:30';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//margin-study//EN', 'CALSCALE:GREGORIAN'];
  (s.weekMinutes || []).forEach((min, i) => {
    if (!(min > 0)) return;
    let d = start; while (weekday(d) !== i) d = addDays(d, 1);
    const [h, m] = time.split(':').map(Number);
    const endMin = h * 60 + m + Math.round(min);
    const end = `${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
    lines.push('BEGIN:VEVENT', `UID:margin-block-${DAYS[i]}@margin-study`, `DTSTAMP:${stamp(from, '00:00')}Z`,
      `DTSTART:${stamp(d, time)}`, `DTEND:${stamp(d, end)}`, `RRULE:FREQ=WEEKLY;BYDAY=${DAYS[i]};UNTIL=${until}`,
      'SUMMARY:Study block', `DESCRIPTION:${Math.round(min)} min. Open MARGIN${url ? ': ' + url : ''}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Study block', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
