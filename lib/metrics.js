const HOUR = 3600;
const DAY = 24 * HOUR;

const num = (v) => (v === null || v === undefined ? null : Number(v));
const first = (...values) => num(values.find((v) => v !== null && v !== undefined));

// Backend bucket sizes that are stored long-term. Every other size is computed
// from raw samples, which are only kept for 30 days.
function chooseBucket(start, end, now = new Date()) {
  const span = (end - start) / 1000;
  const age = (now - start) / 1000;
  if (age > 29 * DAY || span > 14 * DAY) {
    const bucket = span <= 14 * DAY ? HOUR : span <= 120 * DAY ? 6 * HOUR : DAY;
    return { bucket, stored: true };
  }
  if (span <= 2 * HOUR) return { bucket: 60, stored: false };
  if (span <= 8 * HOUR) return { bucket: 300, stored: false };
  if (span <= 36 * HOUR) return { bucket: 900, stored: false };
  return { bucket: 2 * HOUR, stored: false };
}

// Raw samples and aggregated buckets arrive with different field names.
function toPoint(m) {
  const raw = m.timestamp !== undefined;
  const t = new Date(raw ? m.timestamp : m.bucketStart).getTime();
  return {
    t: raw ? Math.floor(t / 60000) * 60000 : t,
    n: raw ? 1 : Number(m.sampleCount) || 1,
    w: first(m.outputPowerWatts, m.avgOutputPowerWatts),
    wMin: first(m.minOutputPowerWatts, m.outputPowerWatts),
    wMax: first(m.maxOutputPowerWatts, m.outputPowerWatts),
    rt: first(m.batteryRuntimeRemainingSeconds, m.avgBatteryRuntimeRemainingSeconds),
    cap: first(m.batteryCapacityPercent, m.avgBatteryCapacityPercent),
    capMin: first(m.minBatteryCapacityPercent, m.batteryCapacityPercent),
    vin: first(m.inputVoltage, m.avgInputVoltage),
  };
}

function toStatus(m) {
  if (!m) return null;
  return {
    t: new Date(m.timestamp).getTime(),
    watts: num(m.outputPowerWatts),
    va: num(m.outputPowerVa),
    load: num(m.outputLoadPercent),
    charge: num(m.batteryCapacityPercent),
    runtime: num(m.batteryRuntimeRemainingSeconds),
    batteryStatus: m.batteryStatus,
    batteryVoltage: num(m.batteryVoltage),
    batteryTemperature: num(m.batteryTemperature),
    inputVoltage: num(m.inputVoltage),
    outputVoltage: num(m.outputVoltage),
    inputFrequency: num(m.inputFrequency),
    onBattery: !!m.onBattery,
    onLine: !!m.onLine,
    onBypass: !!m.onBypass,
    alarm: !!m.alarmsPresent,
  };
}

// Allowlist: the backend's device record also carries SNMP credentials.
function publicDevice(d) {
  return {
    id: d.id,
    name: d.name,
    model: d.model,
    enabled: d.enabled,
    lastPollAt: d.lastPollAt,
    lastPollSuccess: d.lastPollSuccess,
  };
}

// A UPS reads exactly 0 W when its load is too small to measure. The smallest
// load it has ever reported shows where that cutoff is.
function lowestReading(rows) {
  const readings = rows.map((m) => Number(m.maxOutputPowerWatts)).filter((w) => w > 0);
  return readings.length ? readings.reduce((a, b) => Math.min(a, b)) : null;
}

module.exports = { lowestReading, chooseBucket, toPoint, toStatus, publicDevice };
