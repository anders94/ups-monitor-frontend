const dash = '–';
export const watts = (v) => (v == null ? dash : `${Math.round(v).toLocaleString()} W`);
// Loads below what a UPS can measure read as 0 W, so show the cutoff instead.
export const load = (v, floor) => (v != null && floor && v < floor ? `<${watts(floor)}` : watts(v));
export const percent = (v) => (v == null ? dash : `${Math.round(v)}%`);
export const volts = (v) => (v == null ? dash : `${Math.round(v)} V`);
export function duration(seconds) {
  if (seconds == null) return dash;
  if (seconds === 0) return '0 min';
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const minutes = seconds < 3600 ? Math.floor(seconds / 60) : Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}
const thisYear = (t) => new Date(t).getFullYear() === new Date().getFullYear();
export const day = (t) => new Date(t).toLocaleDateString([], {
  month: 'short', day: 'numeric', ...(thisYear(t) ? {} : { year: 'numeric' }),
});
export const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const dateTime = (t) => `${day(t)}, ${time(t)}`;
// "APC 1000VA Basement UPS" -> "Basement"
export const shortName = (name) =>
  name.replace(/\b(APC|UPS|\d+\s*VA)\b/gi, '').replace(/\s+/g, ' ').trim() || name;

// Small DOM builder. Text is always inserted as text, never as HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'color') el.style.setProperty('--c', `var(${value})`);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
