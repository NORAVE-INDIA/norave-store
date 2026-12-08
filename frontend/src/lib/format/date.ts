const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A day sent as YYYY-MM-DD, in words: 30 Nov 2026. Anything else comes back as it was. */
export function formatDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : day;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A day sent as YYYY-MM-DD, short with its weekday: Wed 25 Nov. Anything else comes back as it was. */
export function formatShortDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const month = m && MONTHS[Number(m[2]) - 1];
  if (!m || !month) return day;
  // The day itself, read in UTC so no time zone moves it.
  return `${WEEKDAYS[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()]} ${Number(m[3])} ${month}`;
}

const DAY_IST = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** A moment sent as an ISO time, as its day in IST: 17 Nov 2026. Anything that is not a time comes back empty. */
export function formatInstantDay(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return DAY_IST.format(t).replace("Sept", "Sep");
}

const TIME_IST = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** A moment as its day and time in IST, 12 hour with uppercase AM/PM: 3 Dec 2026, 2:23 PM. Empty when not a time. */
export function formatInstant(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return `${formatInstantDay(iso)}, ${TIME_IST.format(t).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toUpperCase()}`)}`;
}

const WEEKDAY_IST = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });

/** A moment as its weekday and day in IST, for a day still to come: Friday 4 December. Empty when not a time. */
export function formatWeekday(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  return WEEKDAY_IST.format(t).replace(",", "");
}
