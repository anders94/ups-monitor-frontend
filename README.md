# UPS Monitor Frontend

Dashboard for every UPS tracked by `ups-monitor-backend`: watts, estimated runtime and outages, on phone or desktop.

- **All devices** (`#/`): network runtime, total load, a card per UPS, shared watts and runtime graphs, and the past year's outages.
- **One device** (`#/device/:id`): the same layout with every figure scoped to that UPS, plus charge and input voltage.

## Running

```bash
npm install
npm start      # or: npm run dev
npm test
```

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `BACKEND_URL` | `http://127.0.0.1:4000` | `ups-monitor-backend` address |

No page asset comes from the internet, so the site still loads on the local network when the connection is down.

## How it works

`server.js` combines backend calls into two endpoints:

- `GET /api/overview?start&end`: status and time series for every enabled UPS. One failing UPS doesn't affect the others.
- `GET /api/outages`: the past year's outages.

`GET /api/devices` and `GET /health` are also available. Device records are reduced to an allowlist in `lib/metrics.js`, because the backend's copies include SNMP credentials.

The browser code in `public/js` is plain ES modules with no build step.

### Device names

Names decide roles. The UPS with "basement" in its name powers the internet and network gateways, so it supplies the headline runtime. "Servers" is listed second. If nothing matches "basement", the headline is the shortest runtime.

### Outages

- **Recorded** outages come from the backend. Those of 5 minutes or less with input voltage still present are labelled as likely self-tests.
- **Estimated** outages are hours where battery charge fell below 95% with no recorded event. The backend did not record outages before December 2026. Their timing is accurate only to the hour.

### Very small loads

A UPS reports 0 W when its load is too small to measure. The site shows these as, for example, `<43 W`, using the smallest load that UPS reported in the past 29 days. Totals count them as zero and say so.

### Time ranges

The backend keeps raw samples for 30 days, so longer ranges use its stored hourly, 6-hour or daily averages (see `chooseBucket`).
