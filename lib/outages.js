const HOUR_MS = 3600 * 1000;
const LOW_CHARGE = 95; // a mains-fed battery sits at 99-100%
const BRIEF_SECONDS = 5 * 60;
const MAINS_PRESENT_VOLTS = 100;

// Find hours where the battery discharged. Charge also reads low while
// recharging afterwards, so only hours lower than the previous one count.
function estimateOutages(hourly) {
  const found = [];
  let previous = 100;
  for (const m of hourly) {
    if (m.minBatteryCapacityPercent === null || m.minBatteryCapacityPercent === undefined) continue;
    const charge = Number(m.minBatteryCapacityPercent);
    if (charge < LOW_CHARGE && charge < previous) {
      const start = new Date(m.bucketStart).getTime();
      const last = found[found.length - 1];
      if (last && last.end === start) {
        last.end = start + HOUR_MS;
        last.lowestCharge = charge;
      } else {
        found.push({ start, end: start + HOUR_MS, lowestCharge: charge });
      }
    }
    previous = charge;
  }
  return found;
}

function dropRecorded(estimated, recorded, now = Date.now()) {
  return estimated.filter(
    (e) => !recorded.some((r) => r.start < e.end && (r.end ?? now) > e.start)
  );
}

function fromEvent(event, now = Date.now()) {
  const start = new Date(event.eventStart).getTime();
  const end = event.eventEnd ? new Date(event.eventEnd).getTime() : null;
  return {
    start,
    end,
    seconds: Math.round(((end ?? now) - start) / 1000),
    lowestCharge:
      event.batteryCapacityEndPercent == null ? null : Number(event.batteryCapacityEndPercent),
  };
}

const isBrief = (o) => o.end !== null && o.seconds <= BRIEF_SECONDS;

// 'outage', 'self-test' (mains stayed present), or 'brief' when the raw
// samples that would tell them apart are gone.
function classify(outage, samples) {
  if (!isBrief(outage)) return 'outage';
  const volts = samples
    .filter((s) => s.onBattery && s.inputVoltage != null)
    .map((s) => Number(s.inputVoltage));
  if (!volts.length) return 'brief';
  return Math.min(...volts) >= MAINS_PRESENT_VOLTS ? 'self-test' : 'outage';
}

module.exports = { estimateOutages, dropRecorded, fromEvent, classify, isBrief };
