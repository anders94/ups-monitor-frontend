import { h, watts, load, duration, percent, day } from './format.js';
import { LineChart, DURATION_STEPS } from './charts.js';
import { OutageList, lastOutage, stat, swatch } from './parts.js';

const least = (devices) => devices.reduce((a, b) => (a && a.status.runtime <= b.status.runtime ? a : b), null);

function hero(devices) {
  const live = devices.filter((d) => !d.stale && d.status.runtime != null);
  const network = devices.find((d) => d.role === 'network');
  const d = network ?? least(live);
  if (!d?.status) return h('div', { class: 'card hero' }, h('p', { class: 'label' }, 'Runtime'), h('strong', {}, '–'));
  const label = network ? 'Internet and network stay up for about' : `Shortest runtime, ${d.short}`;
  const note = d.stale ? `${d.short} isn't reporting, so this may be out of date`
    : d.status.onBattery ? `On battery now, ${d.short} at ${load(d.status.watts, d.floor)}`
      : `If power failed now, with ${d.short} at ${load(d.status.watts, d.floor)}`;
  return h('div', { class: `card hero${d.stale ? ' stale' : ''}` },
    h('p', { class: 'label' }, label), h('strong', {}, duration(d.status.runtime)), h('p', { class: 'label' }, note));
}

function summary(devices, outages) {
  const live = devices.filter((d) => !d.stale);
  const total = live.length ? live.reduce((sum, d) => sum + (d.status.watts ?? 0), 0) : null;
  const tooLow = live.filter((d) => d.tooLow).map((d) => d.short);
  const shortest = least(live.filter((d) => d.status.runtime != null));
  const last = lastOutage(outages);
  return h('div', { class: 'summary' }, hero(devices),
    h('dl', { class: 'card stats' },
      stat('Total load', watts(total), live.length < devices.length ? `${live.length} of ${devices.length} reporting`
        : tooLow.length ? `plus ${tooLow.join(' and ')}, too low to measure` : `across ${devices.length} UPS units`),
      stat('Shortest runtime', duration(shortest?.status.runtime), shortest?.short),
      stat('Last outage', last ? day(last.start) : outages ? 'None' : '–',
        last && devices.filter((d) => last.ids.includes(d.id)).map((d) => d.short).join(', ') + (last.estimated ? ' (estimated)' : ''))));
}

const card = (d) => h('a', { class: `card device${d.stale ? ' stale' : ''}`, href: `#/device/${d.id}` },
  h('span', { class: 'name' }, swatch(d), d.short),
  h('span', { class: 'figure' }, load(d.status?.watts, d.floor)),
  h('span', { class: 'figure' }, duration(d.status?.runtime)),
  h('span', { class: 'label detail' },
    d.stale ? 'Not reporting' : `${d.status.onBattery ? 'On battery, ' : ''}${d.tooLow ? 'Load too low to measure' : `${percent(d.status.load)} load`}, ${percent(d.status.charge)} charged`));

export class Overview {
  constructor() {
    this.top = h('div', { style: 'display:grid;gap:16px' });
    this.watts = new LineChart({ title: 'Watts', format: watts });
    this.runtime = new LineChart({ title: 'Estimated runtime', format: duration, steps: DURATION_STEPS });
    this.charts = [this.watts, this.runtime];
    this.outages = new OutageList();
    this.parts = [this.top, h('div', { class: 'charts pair' }, this.charts.map((c) => c.el)), this.outages.el];
  }

  update({ devices, start, end, bucket }, outages, missing) {
    // Keep keyboard focus on a device card across background refreshes.
    const focused = this.top.contains(document.activeElement) && document.activeElement.getAttribute('href');
    this.top.replaceChildren(summary(devices, outages), h('div', { class: 'devices' }, devices.map(card)));
    if (focused) this.top.querySelector(`[href="${focused}"]`)?.focus({ preventScroll: true });

    const real = (outages || []).filter((o) => o.kind === 'outage');
    const lines = (value, extra = () => ({})) =>
      devices.map((d) => ({ name: d.short, color: d.color, points: d.series, value, ...extra(d) }));
    this.watts.update({ series: lines((p) => p.w, (d) => ({ format: (v) => load(v, d.floor) })), start, end, bucket, outages: real });
    this.runtime.update({
      series: lines((p) => p.rt, (d) => ({ width: d.role === 'network' ? 3 : 2 })), start, end, bucket, outages: real,
    });
    this.outages.update(outages, devices, missing);
  }
}
