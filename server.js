require('dotenv').config();
const express = require('express');
const path = require('path');
const { lowestReading, chooseBucket, toPoint, toStatus, publicDevice } = require('./lib/metrics');
const { estimateOutages, dropRecorded, fromEvent, classify, isBrief } = require('./lib/outages');

const app = express();
const HOST = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 3000;
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:4000';
const DAY_MS = 24 * 3600 * 1000;
const MAX_RANGE_DAYS = 366;

app.disable('x-powered-by');

async function backend(route, params = {}) {
  const url = new URL(`/api/v1${route}`, BACKEND_URL);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value instanceof Date ? value.toISOString() : value);
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Backend returned ${response.status} for ${route}`);
  return (await response.json()).data;
}

const getDevices = async () =>
  (await backend('/devices')).filter((d) => d.enabled).map(publicDevice);

async function getSeries(id, start, end, { bucket, stored }) {
  const route = `/devices/${id}/metrics/power`;
  const rows = await backend(route, { start, end, bucket });
  if (!stored) return rows.map(toPoint);

  // Stored buckets lag behind by up to one bucket; finish with fresh 2-hour ones.
  const points = rows.map(toPoint);
  const last = points[points.length - 1];
  const resume = new Date(last ? last.t + bucket * 1000 : start);
  if (end - resume > 0 && Date.now() - resume < 29 * DAY_MS) {
    const tail = await backend(route, { start: resume, end, bucket: 7200 });
    points.push(...tail.map(toPoint).filter((p) => p.t >= resume.getTime()));
  }
  return points;
}

const route = (handler) => async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    await handler(req, res);
  } catch (error) {
    console.error(`${req.path}:`, error.message);
    res.status(502).json({ error: 'UPS backend unavailable' });
  }
};

app.get('/api/devices', route(async (_req, res) => {
  res.json({ data: await getDevices() });
}));

// Smallest load a UPS can measure, or null if it hasn't read zero.
const floors = new Map();
async function getFloor(id, status, series) {
  if (status?.watts !== 0 && !series.some((p) => p.wMin === 0)) return null;
  const cached = floors.get(id);
  if (cached && Date.now() - cached.at < DAY_MS) return cached.value;
  const end = new Date();
  const rows = await backend(`/devices/${id}/metrics/power`, {
    start: new Date(end - 29 * DAY_MS), end, bucket: 300,
  });
  const value = lowestReading(rows);
  floors.set(id, { at: Date.now(), value });
  return value;
}

app.get('/api/overview', route(async (req, res) => {
  const end = req.query.end ? new Date(req.query.end) : new Date();
  const start = req.query.start ? new Date(req.query.start) : new Date(end - DAY_MS);
  if (!(end > start) || end - start > MAX_RANGE_DAYS * DAY_MS) {
    return res.status(400).json({ error: 'Invalid time range' });
  }
  const choice = chooseBucket(start, end);
  const devices = await getDevices();
  const data = await Promise.all(devices.map(async (device) => {
    const [status, series] = await Promise.allSettled([
      backend(`/devices/${device.id}/status/current`),
      getSeries(device.id, start, end, choice),
    ]);
    for (const r of [status, series]) {
      if (r.status === 'rejected') console.error(`Device ${device.id}:`, r.reason.message);
    }
    const current = status.status === 'fulfilled' ? toStatus(status.value.currentMetric) : null;
    const points = series.status === 'fulfilled' ? series.value : [];
    const floor = await getFloor(device.id, current, points).catch((error) => {
      console.error(`Device ${device.id} load cutoff:`, error.message);
      return null;
    });
    return {
      ...device,
      status: current,
      series: points,
      floor,
      error: status.status === 'rejected' || series.status === 'rejected',
    };
  }));
  res.json({ now: Date.now(), start, end, bucket: choice.bucket, devices: data });
}));

// Scanning a year of hourly data is slow to change, so estimates are cached.
const estimates = new Map();
async function getEstimates(id) {
  const cached = estimates.get(id);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;
  const end = new Date();
  const hourly = await backend(`/devices/${id}/metrics/power`, {
    start: new Date(end - 365 * DAY_MS), end, bucket: 3600,
  });
  const value = estimateOutages(hourly);
  estimates.set(id, { at: Date.now(), value });
  return value;
}

// What happened during an event never changes once it has ended.
const kinds = new Map();
async function getKind(id, event, outage) {
  if (!isBrief(outage)) return 'outage';
  if (kinds.has(event.id)) return kinds.get(event.id);
  const samples = await backend(`/devices/${id}/metrics/power`, {
    start: new Date(outage.start - 60000), end: new Date(outage.end), bucket: 60,
  });
  const kind = classify(outage, samples);
  kinds.set(event.id, kind);
  return kind;
}

app.get('/api/outages', route(async (_req, res) => {
  const end = new Date();
  const start = new Date(end - 365 * DAY_MS);
  const devices = await getDevices();
  const lists = await Promise.allSettled(devices.map(async ({ id }) => {
    const [events, estimated] = await Promise.all([
      backend(`/devices/${id}/battery-events`, { start, end, limit: 200 }),
      getEstimates(id),
    ]);
    const recorded = await Promise.all(events.map(async (event) => {
      const outage = fromEvent(event);
      return { ...outage, deviceId: id, estimated: false, kind: await getKind(id, event, outage) };
    }));
    return [
      ...recorded,
      ...dropRecorded(estimated, recorded)
        .map((e) => ({ ...e, deviceId: id, estimated: true, kind: 'outage' })),
    ];
  }));
  const data = lists.flatMap((l) => (l.status === 'fulfilled' ? l.value : []));
  const missing = devices.filter((_, i) => lists[i].status === 'rejected').map((d) => d.id);
  if (missing.length) console.error('No outage history for devices', missing.join(', '));
  res.json({ data: data.sort((a, b) => b.start - a.start), missing });
}));

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Chart libraries are served locally so the page loads while the internet is down.
const vendor = {
  'chart.js': path.join(__dirname, 'node_modules/chart.js/dist/chart.umd.js'),
  'chart-dates.js': path.join(__dirname, 'node_modules/chartjs-adapter-date-fns/dist/chartjs-adapter-date-fns.bundle.min.js'),
};
app.get('/vendor/:file', (req, res) => {
  if (!Object.hasOwn(vendor, req.params.file)) return res.sendStatus(404);
  res.sendFile(vendor[req.params.file], { maxAge: '1d' });
});
app.use(express.static(path.join(__dirname, 'public')));

// Start server
app.listen(PORT, HOST, () => {
  console.log(`UPS Monitor Frontend running on http://${HOST}:${PORT}`);
  console.log(`Proxying API requests to ${BACKEND_URL}`);
});
