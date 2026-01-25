# UPS Monitor Frontend

A mobile-first web dashboard for monitoring UPS power consumption with battery event visualization.

## Features

- **Real-time Power Monitoring**: View power consumption graphs with automatic data aggregation
- **Battery Event Tracking**: Visual overlay of power outages and battery events
- **Time Range Controls**: Preset ranges (1h, 6h, 24h, 7d, 30d) plus custom date selection
- **Interactive Charts**: Zoom and pan functionality for detailed analysis
- **Mobile-First Design**: Responsive layout optimized for all screen sizes
- **Dark Mode Support**: Automatic dark mode based on system preferences
- **Statistics Dashboard**: Average, peak, and minimum power consumption metrics

## Prerequisites

- Node.js 16.x or higher
- Backend API running on port 4000 (or configured port)

## Installation

1. Install dependencies:
```bash
npm install
```

2. Configure environment variables (optional):
```bash
cp .env .env.local
# Edit .env.local if needed
```

Default configuration:
- Frontend port: `3000`
- Backend URL: `http://127.0.0.1:4000`

## Usage

### Development Mode
```bash
npm run dev
```
Runs the server with auto-reload on file changes.

### Production Mode
```bash
npm start
```

### Access the Dashboard
Open your browser to `http://localhost:3000`

## Architecture

### Backend Proxy
The Express server proxies API requests to avoid CORS issues and provide a clean separation:

- `GET /api/devices` → Backend `/api/v1/devices`
- `GET /api/devices/:id/metrics/power` → Backend `/api/v1/devices/:id/metrics/power`
- `GET /api/devices/:id/battery-events` → Backend `/api/v1/devices/:id/battery-events`

### Frontend Stack
- **Bootstrap 5**: Responsive UI framework
- **Chart.js**: Interactive charting library
- **Vanilla JavaScript**: No build step required

## API Testing

Test the proxy endpoints:

```bash
# List devices
curl http://localhost:3000/api/devices

# Get power metrics
curl "http://localhost:3000/api/devices/1/metrics/power?start=2026-01-24T00:00:00Z&end=2026-01-25T00:00:00Z"

# Get battery events
curl "http://localhost:3000/api/devices/1/battery-events?start=2026-01-24T00:00:00Z&end=2026-01-25T00:00:00Z"

# Health check
curl http://localhost:3000/health
```

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Frontend server port |
| `BACKEND_URL` | `http://127.0.0.1:4000` | Backend API URL |

### Time Range Limits

- **Minimum Range**: 1 hour
- **Maximum Range**: 90 days
- **Default Range**: 24 hours

## Features in Detail

### Power Consumption Graph
- Line chart showing average output power in watts
- Auto-scaled based on data range
- Zoom in/out with mouse wheel or pinch gestures
- Pan by dragging the chart
- Hover tooltips with exact values

### Battery Events Overlay
- Semi-transparent red bars indicate power outages
- Tooltip shows event duration and battery capacity drop
- Events span their actual duration on the timeline

### Statistics Summary
- **Average Power**: Mean power consumption over selected period
- **Peak Power**: Maximum power recorded
- **Min Power**: Minimum power recorded
- **Battery Events**: Count of power outage events
- **Total Outage Time**: Cumulative duration of all events

### Responsive Design
- **Mobile (< 576px)**: Stacked layout, touch-optimized controls
- **Tablet (576-992px)**: Two-column stats grid
- **Desktop (> 992px)**: Full horizontal layout with larger chart

## Troubleshooting

### Backend Connection Error
**Problem**: "Failed to load devices" error on startup

**Solution**:
1. Verify backend is running: `curl http://localhost:4000/health`
2. Check backend URL in `.env`
3. Ensure backend API paths match expected format (`/api/v1/...`)

### No Data Displayed
**Problem**: Chart is empty despite device being selected

**Solution**:
1. Check browser console for errors (F12 → Console)
2. Verify time range is valid (start < end)
3. Confirm backend has data for selected time range
4. Test API directly with curl commands above

### Chart Not Rendering
**Problem**: Blank chart area

**Solution**:
1. Ensure Chart.js libraries are loading (check Network tab)
2. Verify canvas element exists in DOM
3. Check browser console for JavaScript errors

## Browser Support

- Chrome 90+
- Firefox 88+
- Safari 14+
- Edge 90+
- Mobile browsers (iOS Safari, Chrome Mobile)

## Performance

- Chart.js efficiently handles up to 10,000 data points
- Backend auto-aggregation prevents data overload
- Lazy loading of statistics
- Debounced resize handlers

## Security

- No authentication required (as per specification)
- Backend API not exposed to external network
- CORS handled server-side
- Input validation on time ranges

## Future Enhancements

- [ ] Real-time updates via WebSocket
- [ ] Export graph as PNG/PDF
- [ ] CSV data export
- [ ] Alert threshold visualization
- [ ] Multi-device comparison view
- [ ] Custom aggregation intervals
- [ ] PWA support for offline access
- [ ] User preference persistence

## License

MIT

## Support

For issues or questions, please check:
1. This README troubleshooting section
2. Backend API documentation
3. Browser console for error messages
