const HOUR = 3600 * 1000;
export const RANGES = { '1h': 1, '6h': 6, '24h': 24, '7d': 168, '30d': 720, '90d': 2160 };
const KEY = 'ups-range';

function savedRange() {
  try {
    const r = JSON.parse(localStorage.getItem(KEY));
    if (RANGES[r?.preset] || (r?.start < r?.end)) return r;
  } catch { /* fall through to the default */ }
  return { preset: '24h' };
}

export const state = { range: savedRange(), data: null, outages: null, missing: [], problem: null };

export function setRange(range) {
  state.range = range;
  try { localStorage.setItem(KEY, JSON.stringify(range)); } catch { /* private mode */ }
}

export function bounds() {
  const { preset, start, end } = state.range;
  if (!preset) return { start, end };
  const now = Date.now();
  return { start: now - RANGES[preset] * HOUR, end: now };
}

export function routeDeviceId() {
  const match = location.hash.match(/^#\/device\/(\d+)$/);
  return match ? Number(match[1]) : null;
}
