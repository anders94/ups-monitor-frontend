import { h, watts, load, duration, percent, volts, day } from './format.js';
import { LineChart, DURATION_STEPS } from './charts.js';
import { OutageList, lastOutage, stat } from './parts.js';

const pick = (points, key, fn) => {
  const values = points.map((p) => p[key]).filter((v) => v != null);
  return values.length ? fn(...values) : null;
};
function average(points) {
  const valid = points.filter((p) => p.w != null);
  const samples = valid.reduce((sum, p) => sum + p.n, 0);
  return samples ? valid.reduce((sum, p) => sum + p.w * p.n, 0) / samples : null;
}

function top(d, outages, bucket) {
  const s = d.status ?? {};
  const show = (v) => load(v, d.floor);
  const last = lastOutage(outages);
  const averaged = bucket > 60;
  return h('div', { class: `summary${d.stale ? ' stale' : ''}` },
    h('div', { class: 'card hero' },
      h('p', { class: 'label' }, d.role === 'network' ? 'Internet and network stay up for about' : `${d.short} can run for about`),
      h('strong', {}, duration(s.runtime)),
      h('p', { class: 'label' }, d.stale ? 'Not reporting, so this may be out of date'
        : s.onBattery ? `On battery now at ${show(s.watts)}` : `If power failed now, at ${show(s.watts)}`)),
    h('dl', { class: 'card stats' },
      stat('Load now', show(s.watts), d.tooLow ? 'too low for this UPS to measure' : `${percent(s.load)} of capacity`),
      stat('Average load', show(average(d.series)), 'in this period'),
      stat('Load range', `${show(pick(d.series, 'wMin', Math.min))} to ${show(pick(d.series, 'wMax', Math.max))}`, 'in this period'),
      stat('Lowest runtime', duration(pick(d.series, 'rt', Math.min)), averaged ? `lowest ${duration(bucket)} average` : 'in this period'),
      stat('Battery', percent(s.charge), s.batteryTemperature == null ? null : `${s.batteryTemperature}°C, ${volts(s.batteryVoltage)}`),
      stat('Input', volts(s.inputVoltage), `Output ${volts(s.outputVoltage)}`),
      stat('Last outage', last ? day(last.start) : outages ? 'None' : '–', last?.estimated && 'estimated')));
}

export class DeviceView {
  constructor(id) {
    this.id = id;
    this.top = h('div');
    this.watts = new LineChart({ title: 'Watts', format: watts });
    this.runtime = new LineChart({ title: 'Estimated runtime', format: duration, steps: DURATION_STEPS });
    this.charge = new LineChart({ title: 'Battery charge', format: percent, max: 100 });
    this.input = new LineChart({ title: 'Input voltage', format: volts, zero: false });
    this.charts = [this.watts, this.runtime, this.charge, this.input];
    this.outages = new OutageList();
    this.parts = [this.top, h('div', { class: 'charts pair' }, this.charts.map((c) => c.el)), this.outages.el];
  }

  update({ devices, start, end, bucket }, allOutages, missing) {
    const d = devices.find((x) => x.id === this.id);
    const outages = allOutages && allOutages.filter((o) => o.deviceId === this.id);
    this.top.replaceChildren(top(d, outages, bucket));
    const shared = { start, end, bucket, outages: (outages || []).filter((o) => o.kind === 'outage') };
    const draw = (chart, value, extra) =>
      chart.update({ ...shared, series: [{ name: d.short, color: d.color, points: d.series, value, ...extra }] });
    draw(this.watts, (p) => p.w, {
      format: (v) => load(v, d.floor),
      ...(bucket > 60 ? { band: [(p) => p.wMin, (p) => p.wMax] } : {}),
    });
    draw(this.runtime, (p) => p.rt);
    draw(this.charge, (p) => p.capMin ?? p.cap);
    draw(this.input, (p) => p.vin);
    this.outages.update(outages, [d], missing);
  }
}
