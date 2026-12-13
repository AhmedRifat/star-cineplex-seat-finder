const normalizeDigits = (value) => value.replace(/[০-৯]/g, (digit) => '০১২৩৪৫৬৭৮৯'.indexOf(digit));
const normalizeMonth = (value) => value.trim().toLowerCase().normalize('NFC').replace(/[.,]+$/, '').replaceAll('ী', 'ি');
const monthNames = new Map();
for (const locale of ['en-GB', 'en-US', 'bn-BD']) {
  for (const month of ['short', 'long']) {
    const formatter = new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' });
    for (let index = 0; index < 12; index++) {
      monthNames.set(normalizeMonth(formatter.format(Date.UTC(2000, index, 1))), index);
    }
  }
}

const bangladeshDate = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Dhaka',
});

function findMonth(value) {
  const name = normalizeMonth(value);
  if (monthNames.has(name)) return monthNames.get(name);
  if (name.length < 3) return undefined;
  const matches = new Set([...monthNames].filter(([key]) => key.startsWith(name)).map(([, index]) => index));
  return matches.size === 1 ? matches.values().next().value : undefined;
}

export function scheduleDateKeys(labels, now = new Date()) {
  const { year, month, day } = Object.fromEntries(bangladeshDate.formatToParts(now)
    .filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, Number(value)]));
  const today = Date.UTC(year, month - 1, day);
  const dates = new Map();

  for (const label of labels) {
    const match = /\s(\d{1,2})\s+(.+)$/.exec(normalizeDigits(label));
    if (!match) continue;
    const dayOfMonth = Number(match[1]);
    const monthIndex = findMonth(match[2]);
    if (monthIndex === undefined) continue;

    // The posted date chips omit the year.
    const possibleDates = [year, year + 1, year - 1]
      .map((candidate) => new Date(Date.UTC(candidate, monthIndex, dayOfMonth)))
      .filter((candidate) => candidate.getUTCMonth() === monthIndex)
      .sort((a, b) => Math.abs(a - today) - Math.abs(b - today));
    if (possibleDates.length) dates.set(possibleDates[0].toISOString().slice(0, 10), label);
  }
  return dates;
}

export function seatPageDateKey(details) {
  const match = /\b(\d{1,2})\s+(\S+)\s+(\d{4})\b/.exec(normalizeDigits(details));
  if (!match) return null;
  const [, day, month, year] = match;
  const monthIndex = findMonth(month);
  if (monthIndex === undefined) return null;
  const date = new Date(Date.UTC(Number(year), monthIndex, Number(day)));
  return date.getUTCMonth() === monthIndex ? date.toISOString().slice(0, 10) : null;
}

export function showtimeMinutes(value) {
  let time = normalizeDigits(value.trim());
  const bangla = /^(ভোর|সকাল|দুপুর|বিকেল|বিকাল|সন্ধ্যা|রাত)\s+(\d{1,2}):(\d{2})$/.exec(time);
  if (bangla) {
    const [, period, hour, minute] = bangla;
    const morning = period === 'ভোর' || period === 'সকাল' ||
      (period === 'রাত' && (Number(hour) < 8 || Number(hour) === 12));
    time = `${hour}:${minute} ${morning ? 'AM' : 'PM'}`;
  }
  const match = /^(\d{1,2})(?::(\d{2}))?(?:\s*([ap])\.?m\.?)?$/i.exec(time);
  if (!match) return null;

  const [, hourText, minuteText, period] = match;
  const hour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  if ((!minuteText && !period) || minute > 59 || (period ? hour < 1 || hour > 12 : hour > 23)) return null;
  return (period ? hour % 12 + (period.toLowerCase() === 'p' ? 12 : 0) : hour) * 60 + minute;
}

export function inShowtimeRange(time, start, end) {
  if (start === null) return end === null || time <= end;
  if (end === null) return time >= start;
  if (start <= end) return time >= start && time <= end;
  return time >= start || time <= end;
}
