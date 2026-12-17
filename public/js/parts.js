import { h, duration, percent, dateTime, day } from './format.js';

export const swatch = (device) => h('span', { class: 'swatch', color: device.color });

export const stat = (label, value, note) =>
  h('div', {}, h('dt', { class: 'label' }, label), h('dd', {}, value, note && h('div', { class: 'note' }, note)));

const names = (devices) => devices.map((d) => d.short).join(' and ');
const mainsPresent = (d) => d.status.inputVoltage >= 100;

// What needs attention, most urgent first.
export function assess(devices) {
  const live = devices.filter((d) => !d.stale);
  const found = [];
  for (const d of live.filter((x) => x.status.onBattery)) {
    found.push(mainsPresent(d)
      ? { level: 'warning', title: `${d.short} is running on battery with mains power present`, detail: 'Most likely a self-test.' }
      : { level: 'critical', title: `${d.short} is on battery: ${duration(d.status.runtime)} left`, detail: `${percent(d.status.charge)} charge` });
  }
  for (const d of live.filter((x) => ['low', 'depleted'].includes(x.status.batteryStatus))) {
    found.push({ level: 'critical', title: `${d.short} battery is ${d.status.batteryStatus}` });
  }
  for (const d of devices.filter((x) => x.stale)) {
    found.push({
      level: 'warning', title: `${d.short} isn't reporting`,
      detail: d.status ? `Last reading ${dateTime(d.status.t)}. The figures shown for it are old.` : 'No readings available.',
    });
  }
  for (const d of live.filter((x) => !x.status.onBattery && !x.status.onLine)) {
    found.push({ level: 'warning', title: d.status.onBypass ? `${d.short} is in bypass, with no battery protection` : `${d.short} reports an unusual output state` });
  }
  for (const d of live.filter((x) => x.status.alarm && x.status.onLine)) {
    found.push({ level: 'warning', title: `${d.short} has an active alarm`, detail: 'Check the UPS display for details.' });
  }
  return found.sort((a, b) => (a.level === 'critical' ? 0 : 1) - (b.level === 'critical' ? 0 : 1));
}

const ICONS = {
  good: 'M10 1a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-1.2 12.6L5 9.8l1.4-1.4 2.4 2.4 4.8-4.8L15 7.4Z',
  warning: 'M10 1 .5 18h19ZM9 7h2v5H9Zm0 6.5h2v2H9Z',
};
function icon(level) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[level === 'good' ? 'good' : 'warning']);
  path.setAttribute('fill', `var(--${level})`);
  svg.append(path);
  return svg;
}
export const statusLine = ({ level, title, detail }) =>
  h('div', { class: `status ${level}` }, icon(level), h('div', {}, h('p', {}, title), detail && h('p', {}, detail)));

export function banner(devices, problem) {
  const items = assess(devices);
  if (problem) items.unshift({ level: 'warning', ...problem });
  if (!items.length && devices.length) {
    items.push({
      level: 'good',
      title: devices.length > 1 ? `All ${devices.length} on mains power` : `${names(devices)} is on mains power`,
    });
  }
  return items.map(statusLine);
}

const KIND = { 'self-test': 'Likely self-test', brief: 'Brief, cause unknown' };

export function lastOutage(outages) {
  const real = (outages || []).filter((o) => o.kind === 'outage');
  if (!real.length) return null;
  const { start } = real[0];
  return { start, estimated: real[0].estimated, ids: real.filter((o) => Math.abs(o.start - start) < 3600000).map((o) => o.deviceId) };
}

export class OutageList {
  constructor() {
    this.list = h('ul', { class: 'outages' });
    this.note = h('p', { class: 'label' });
    this.el = h('section', { class: 'card' }, h('h2', {}, 'Outages in the past year'), this.note, this.list);
  }

  update(outages, devices, missing = []) {
    const byId = new Map(devices.map((d) => [d.id, d]));
    const shown = (outages || []).filter((o) => byId.has(o.deviceId));
    const gaps = devices.filter((d) => missing.includes(d.id)).map((d) => d.short);
    this.note.textContent = [
      gaps.length && `History for ${gaps.join(' and ')} isn't available right now.`,
      shown.some((o) => o.estimated) && 'Estimated outages are worked out from hourly battery charge, so their timing is approximate.',
    ].filter(Boolean).join(' ');
    if (!shown.length) {
      this.list.replaceChildren(h('li', { class: 'label' }, outages && !gaps.length ? 'None recorded' : 'Not available right now'));
      return;
    }
    this.list.replaceChildren(...shown.map((o) => h('li', {},
      h('span', { class: 'who' }, swatch(byId.get(o.deviceId)), byId.get(o.deviceId).short),
      h('span', { class: 'amount' },
        o.estimated ? `Fell to ${percent(o.lowestCharge)}` : o.end ? duration(o.seconds) : `${duration(o.seconds)} so far`),
      h('span', { class: 'when' }, o.estimated ? `${day(o.start)}, around ${new Date(o.start).toLocaleTimeString([], { hour: 'numeric' })}` : dateTime(o.start)),
      h('span', { class: 'kind' },
        o.estimated ? 'Estimated' : KIND[o.kind] ?? (o.end ? `Ended at ${percent(o.lowestCharge)} charge` : 'Ongoing')))));
  }
}
