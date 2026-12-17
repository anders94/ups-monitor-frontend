import { h, time } from './format.js';
import { state, setRange, bounds, routeDeviceId, RANGES } from './state.js';
import { loadOverview, loadOutages } from './api.js';
import { Overview } from './overview.js';
import { DeviceView } from './device.js';
import { banner, swatch } from './parts.js';

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 30 * 1000;
let view = null;
let request = null;
let lastLoad = 0;

function renderNav(devices) {
  const id = routeDeviceId();
  const link = (href, current, ...content) =>
    h('a', { href, 'aria-current': current ? 'page' : null }, ...content);
  const focused = $('nav').contains(document.activeElement) && document.activeElement.getAttribute('href');
  $('nav').replaceChildren(link('#/', id === null, 'All'),
    ...devices.map((d) => link(`#/device/${d.id}`, id === d.id, swatch(d), d.short)));
  if (focused) $('nav').querySelector(`[href="${focused}"]`)?.focus();
}

function renderRanges() {
  const button = (name, pressed, onclick) =>
    h('button', { type: 'button', 'aria-pressed': String(pressed), onclick }, name);
  $('ranges').replaceChildren(
    ...Object.keys(RANGES).map((name) => button(name, state.range.preset === name, () => {
      $('custom').hidden = true;
      setRange({ preset: name });
      renderRanges();
      load(true);
    })),
    button('Custom', !state.range.preset, () => {
      $('custom').hidden = !$('custom').hidden;
      if (!$('custom').hidden) fillCustom();
    }));
}

function fillCustom() {
  const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const { start, end } = bounds();
  $('custom').elements.start.value = local(start);
  $('custom').elements.end.value = local(end);
}

$('custom').addEventListener('submit', (event) => {
  event.preventDefault();
  const start = new Date(event.target.elements.start.value).getTime();
  const end = new Date(event.target.elements.end.value).getTime();
  const days = (end - start) / 86400000;
  const error = !(days > 0) ? 'The start must be before the end.'
    : days < 1 / 24 ? 'Choose at least one hour.'
      : days > 365 ? 'Choose a year or less.' : '';
  event.target.querySelector('.form-error').textContent = error;
  if (error) return;
  setRange({ start, end });
  renderRanges();
  load(true);
});

function render() {
  const { data, outages, problem } = state;
  if (!data) {
    $('banner').replaceChildren(...banner([], problem));
    if (problem) $('view').replaceChildren();
    return;
  }
  const id = routeDeviceId();
  const device = data.devices.find((d) => d.id === id);
  if (id !== null && !device) { location.replace('#/'); return; }

  renderNav(data.devices);
  // On a device page, urgent problems elsewhere still show.
  $('banner').replaceChildren(...banner(
    device ? data.devices.filter((d) => d === device || (!d.stale && d.status.onBattery)) : data.devices, problem));
  const key = device ? `device-${id}` : 'overview';
  if (view?.key !== key) {
    view?.charts.forEach((c) => c.destroy());
    view = device ? new DeviceView(id) : new Overview();
    view.key = key;
    $('view').replaceChildren(...view.parts);
    scrollTo(0, 0);
  }
  view.update(data, outages, state.missing);
  document.title = device ? `${device.short} UPS` : 'UPS monitor';
}

async function load(userAction = false) {
  if (request && !userAction) return;
  request?.abort();
  const current = new AbortController();
  request = current;
  if (userAction) $('view').classList.add('loading');
  const [overview, outages] = await Promise.allSettled([
    loadOverview(bounds(), current.signal), loadOutages(current.signal),
  ]);
  if (request !== current) return; // a newer request replaced this one
  request = null;
  $('view').classList.remove('loading');
  if (outages.status === 'fulfilled') {
    state.outages = outages.value.data;
    state.missing = outages.value.missing;
  }
  if (overview.status === 'fulfilled') {
    state.data = overview.value;
    state.problem = null;
    lastLoad = Date.now();
  } else {
    console.error(overview.reason);
    state.problem = {
      title: "Can't reach the UPS monitor",
      detail: state.data ? `Showing readings from ${time(lastLoad)}. Trying again shortly.` : 'Trying again shortly.',
    };
  }
  render();
}

addEventListener('hashchange', render);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => view?.charts.forEach((c) => c.retheme()));
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
renderRanges();
load(true);
