import { shortName } from './format.js';

async function get(url, signal) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

const STALE_MS = 3.5 * 60 * 1000; // the backend polls every minute
const roleOf = (name) => (/basement/i.test(name) ? 'network' : /servers?\b/i.test(name) ? 'servers' : null);
const ORDER = { network: 0, servers: 1 };

export async function loadOverview({ start, end }, signal) {
  const query = new URLSearchParams({
    start: new Date(start).toISOString(), end: new Date(end).toISOString(),
  });
  const data = await get(`/api/overview?${query}`, signal);
  data.start = start;
  data.end = end;
  data.devices = data.devices
    .map((d) => ({
      ...d,
      short: shortName(d.name),
      role: roleOf(d.name),
      // Zero watts with the output on means too small to measure, not no load.
      tooLow: d.status?.watts === 0 && (d.status.onLine || d.status.onBattery),
      // Compared with the server's clock, since the phone's may be off.
      stale: !d.status || !d.lastPollSuccess || data.now - d.status.t > STALE_MS,
    }))
    .sort((a, b) => (ORDER[a.role] ?? 2) - (ORDER[b.role] ?? 2) || a.id - b.id);
  data.devices.forEach((d, i) => { d.color = `--series-${Math.min(i + 1, 5)}`; });
  return data;
}

export const loadOutages = async (signal) => get('/api/outages', signal);
