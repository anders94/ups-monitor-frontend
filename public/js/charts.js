import { h, dateTime } from './format.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');

// Shades outages behind the lines and draws the hover crosshair.
const overlay = {
  id: 'overlay',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea: a, scales: { x } } = chart;
    ctx.save();
    // One path per shade, so simultaneous outages on several UPSes don't darken.
    for (const [estimated, opacity] of [[true, 0.16], [false, 0.3]]) {
      ctx.beginPath();
      for (const o of chart.$outages || []) {
        if (o.estimated !== estimated) continue;
        const left = Math.max(a.left, x.getPixelForValue(o.start));
        const right = Math.min(a.right, x.getPixelForValue(o.end ?? Date.now()));
        if (right < a.left || left > a.right) continue;
        ctx.rect(left, a.top, Math.max(2, right - left), a.bottom - a.top);
      }
      ctx.fillStyle = alpha(css('--critical'), opacity);
      ctx.fill();
    }
    ctx.restore();
  },
  afterDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements();
    if (!active?.length) return;
    const { ctx, chartArea: a } = chart;
    ctx.save();
    ctx.strokeStyle = css('--axis');
    ctx.beginPath();
    ctx.moveTo(active[0].element.x, a.top);
    ctx.lineTo(active[0].element.x, a.bottom);
    ctx.stroke();
    ctx.restore();
  },
};

// Round steps for a time axis, in seconds.
export const DURATION_STEPS = [60, 300, 600, 900, 1800, 3600, 7200, 14400, 28800];

// A titled chart with legend, tooltip and table. `update` redraws in place, so
// background refreshes don't disturb the page.
export class LineChart {
  constructor({ title, format, zero = true, max, steps }) {
    Object.assign(this, { format, zero, max, steps });
    this.title = title;
    this.heading = h('h2', {}, title);
    this.legend = h('div', { class: 'legend' });
    this.canvas = h('canvas', { role: 'img', 'aria-label': `${title} over time` });
    this.none = h('p', { class: 'empty', hidden: true }, 'No data in this period');
    this.table = h('div', { class: 'scroll', tabindex: 0 });
    this.details = h('details', { ontoggle: () => this.fillTable() },
      h('summary', {}, 'Show as table'), this.table);
    this.el = h('section', { class: 'card' },
      h('div', { class: 'chart-head' }, this.heading, this.legend),
      h('div', { class: 'plot' }, this.canvas, this.none), this.details);
  }

  // series: [{ name, color, points, value, band?: [min, max], width?, format? }]
  update({ series, start, end, bucket, outages }) {
    this.last = { series, start, end, bucket, outages };
    const times = [...new Set(series.flatMap((s) => s.points.map((p) => p.t)))].sort((a, b) => a - b);
    this.rows = times.map((t) => ({ t, values: [] }));
    const datasets = [];
    series.forEach((s, i) => {
      const byTime = new Map(s.points.map((p) => [p.t, p]));
      times.forEach((t, k) => {
        const p = byTime.get(t);
        this.rows[k].values[i] = p ? s.value(p) : null;
      });
      const color = css(s.color);
      const base = {
        format: s.format ?? this.format, borderColor: color, backgroundColor: color, pointRadius: 0, pointHoverRadius: 4,
        pointHoverBorderColor: css('--surface'), pointHoverBorderWidth: 2,
        borderJoinStyle: 'round', clip: 4, spanGaps: bucket * 1000 * 2.5,
      };
      datasets.push({
        ...base, label: s.name, borderWidth: s.width ?? 2, order: i,
        data: this.rows.map((r) => ({ x: r.t, y: r.values[i] })),
      });
      if (s.band) {
        const [low, high] = s.band.map((get) => times.map((t) => ({ x: t, y: byTime.has(t) ? get(byTime.get(t)) : null })));
        const edge = { ...base, borderWidth: 0, pointHoverRadius: 0, order: 10, isBand: true };
        datasets.push({ ...edge, label: 'Highest', data: high, fill: '+1', backgroundColor: alpha(color, 0.18) });
        datasets.push({ ...edge, label: 'Lowest', data: low, fill: false });
      }
    });

    const visible = outages.filter((o) => o.start < end && (o.end ?? Date.now()) > start);
    this.legend.replaceChildren(
      ...(series.length > 1 ? series.map((s) => h('span', { color: s.color }, h('i'), s.name)) : []),
      ...(visible.length ? [h('span', {}, h('i', { class: 'band' }), 'Outage')] : []));
    this.none.hidden = this.rows.some((r) => r.values.some((v) => v != null));

    if (!this.chart) this.chart = new Chart(this.canvas, this.config());
    const { chart } = this;
    chart.$outages = visible;
    chart.data.datasets = datasets;
    const days = (end - start) / 86400000;
    Object.assign(chart.options.scales.x, { min: start, max: end });
    chart.options.scales.x.time.unit = days > 2 ? 'day' : days < 0.1 ? 'minute' : 'hour';
    if (this.steps) {
      const top = Math.max(1, ...this.rows.flatMap((r) => r.values.filter((v) => v != null)));
      const step = this.steps.find((x) => top / x <= 6) ?? Math.ceil(top / 6);
      chart.options.scales.y.max = Math.ceil(top / step) * step;
      chart.options.scales.y.ticks.stepSize = step;
    }
    chart.update('none');
    this.fillTable();
  }

  config() {
    const muted = css('--muted');
    const font = { family: 'system-ui, -apple-system, "Segoe UI", sans-serif', size: 12 };
    return {
      type: 'line',
      data: { datasets: [] },
      plugins: [overlay],
      options: {
        animation: false, responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            type: 'time',
            time: { displayFormats: { minute: 'h:mm a', hour: 'h a', day: 'MMM d' } },
            grid: { display: false }, border: { color: css('--axis') },
            ticks: { color: muted, font, maxRotation: 0, autoSkipPadding: 20 },
          },
          y: {
            beginAtZero: this.zero, max: this.max, grace: this.max || this.steps ? 0 : '5%',
            grid: { color: css('--grid') }, border: { display: false },
            ticks: { color: muted, font, maxTicksLimit: this.steps ? 8 : 6, callback: (v) => this.format(v) },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: css('--surface'), titleColor: muted, bodyColor: css('--ink'),
            borderColor: css('--axis'), borderWidth: 1, padding: 10, usePointStyle: true,
            titleFont: { ...font, weight: 400 }, bodyFont: { ...font, size: 13 },
            callbacks: {
              title: (items) => (items.length ? dateTime(items[0].parsed.x) : ''),
              label: (item) => `${item.dataset.format(item.parsed.y)}  ${item.dataset.label}`,
              labelPointStyle: () => ({ pointStyle: 'line', rotation: 0 }),
            },
          },
        },
      },
    };
  }

  fillTable() {
    if (!this.details.open || !this.rows) return;
    this.table.replaceChildren(h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Time'), this.last.series.map((s) => h('th', {}, s.name)))),
      h('tbody', {}, [...this.rows].reverse().map((r) =>
        h('tr', {}, h('td', {}, dateTime(r.t)), r.values.map((v, i) => h('td', {}, (this.last.series[i].format ?? this.format)(v))))))));
  }

  // Canvas colors are fixed when drawn, so a light/dark switch needs a rebuild.
  retheme() {
    this.chart?.destroy();
    this.chart = null;
    if (this.last) this.update(this.last);
  }

  destroy() { this.chart?.destroy(); }
}
