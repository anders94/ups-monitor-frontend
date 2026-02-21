// Application State
const state = {
  selectedDeviceId: null,
  timeRange: { start: null, end: null },
  activePresetHours: null,
  autoRefreshTimer: null,
  chart: null,
  devices: []
};

// DOM Elements
const elements = {
  deviceSelector: document.getElementById('deviceSelector'),
  loadingSpinner: document.getElementById('loadingSpinner'),
  timeRangeBtns: document.querySelectorAll('.time-range-btn'),
  customStart: document.getElementById('customStart'),
  customEnd: document.getElementById('customEnd'),
  applyCustomRange: document.getElementById('applyCustomRange'),
  chartCanvas: document.getElementById('powerChart'),
  avgPower: document.getElementById('avgPower'),
  peakPower: document.getElementById('peakPower'),
  minPower: document.getElementById('minPower'),
  batteryEvents: document.getElementById('batteryEvents'),
  outageTime: document.getElementById('outageTime')
};

// Utility Functions
function showLoading() {
  elements.loadingSpinner.classList.remove('d-none');
}

function hideLoading() {
  elements.loadingSpinner.classList.add('d-none');
}

function showToast(message, type = 'danger') {
  const toast = document.createElement('div');
  toast.className = `alert alert-${type} alert-dismissible fade show position-fixed top-0 start-50 translate-middle-x mt-3`;
  toast.style.zIndex = '9999';
  toast.innerHTML = `
    ${message}
    <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
  `;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 5000);
}

function formatDateTime(date) {
  return date.toISOString();
}

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

// API Functions
async function fetchDevices() {
  try {
    const response = await fetch('/api/devices');
    if (!response.ok) throw new Error('Failed to fetch devices');

    const data = await response.json();
    state.devices = data.data || [];

    // Populate device selector
    elements.deviceSelector.innerHTML = state.devices.length === 0
      ? '<option value="">No devices found</option>'
      : state.devices.map(device =>
          `<option value="${device.id}">${device.name || `Device ${device.id}`}</option>`
        ).join('');

    elements.deviceSelector.disabled = state.devices.length === 0;

    // Auto-select first device
    if (state.devices.length > 0) {
      state.selectedDeviceId = state.devices[0].id;
      elements.deviceSelector.value = state.selectedDeviceId;
    }

    return state.devices;
  } catch (error) {
    console.error('Error fetching devices:', error);
    showToast('Failed to load devices. Please check backend connection.', 'danger');
    elements.deviceSelector.innerHTML = '<option value="">Error loading devices</option>';
    return [];
  }
}

/**
 * Calculate appropriate bucket size in seconds based on time range
 * Aims for 60-120 data points for optimal chart resolution
 */
function calculateBucketSize(start, end) {
  const durationMs = end - start;
  const durationHours = durationMs / (1000 * 60 * 60);

  // Target ~100 data points for good resolution
  if (durationHours <= 1) {
    return 60;        // 1 minute for <= 1 hour
  } else if (durationHours <= 6) {
    return 300;       // 5 minutes for <= 6 hours (~72 points)
  } else if (durationHours <= 24) {
    return 900;       // 15 minutes for <= 24 hours (~96 points)
  } else if (durationHours <= 168) { // 7 days
    return 7200;      // 2 hours for <= 7 days (~84 points)
  } else {
    return 28800;     // 8 hours for > 7 days (~90 points for 30 days)
  }
}

async function fetchMetrics(deviceId, start, end) {
  try {
    const bucketSize = calculateBucketSize(start, end);
    const url = `/api/devices/${deviceId}/metrics/power?start=${formatDateTime(start)}&end=${formatDateTime(end)}&bucket=${bucketSize}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to fetch metrics');

    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error('Error fetching metrics:', error);
    showToast('Failed to load power metrics.', 'danger');
    return [];
  }
}

async function fetchBatteryEvents(deviceId, start, end) {
  try {
    const url = `/api/devices/${deviceId}/battery-events?start=${formatDateTime(start)}&end=${formatDateTime(end)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Failed to fetch battery events');

    const data = await response.json();
    return data.data || [];
  } catch (error) {
    console.error('Error fetching battery events:', error);
    showToast('Failed to load battery events.', 'warning');
    return [];
  }
}

// Chart Functions
function initChart() {
  const ctx = elements.chartCanvas.getContext('2d');

  state.chart = new Chart(ctx, {
    type: 'line',
    data: {
      datasets: [
        // Dataset 0: Maximum Power (invisible upper boundary, fill down to average with orange)
        {
          label: 'Maximum Power',
          data: [],
          borderColor: 'transparent',
          backgroundColor: 'rgba(255, 99, 99, 0.85)',  // Light red - used for tooltip/legend
          borderWidth: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: { target: '+1', above: 'rgba(255, 99, 99, 0.25)', below: 'rgba(255, 99, 99, 0.25)' },
          yAxisID: 'y',
          order: 3
        },
        // Dataset 1: Average Power (white line, fill down to minimum with cyan)
        {
          label: 'Average Power',
          data: [],
          borderColor: 'rgb(255, 255, 255)',
          backgroundColor: 'rgb(255, 255, 255)',  // White - used for tooltip/legend
          borderWidth: 2,
          fill: { target: '+1', above: 'rgba(102, 187, 106, 0.2)', below: 'rgba(102, 187, 106, 0.2)' },
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
          yAxisID: 'y',
          order: 1
        },
        // Dataset 2: Minimum Power (invisible lower boundary)
        {
          label: 'Minimum Power',
          data: [],
          borderColor: 'transparent',
          backgroundColor: 'rgba(102, 187, 106, 0.85)',  // Light green - used for tooltip/legend
          borderWidth: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false,
          yAxisID: 'y',
          order: 2
        },
        // Dataset 3: Battery Events
        {
          label: 'Battery Events',
          data: [],
          backgroundColor: 'rgba(255, 0, 0, 0.4)',
          borderColor: 'rgb(255, 0, 0)',
          borderWidth: 1,
          type: 'bar',
          barPercentage: 1.0,
          categoryPercentage: 1.0,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false
      },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            generateLabels: function(chart) {
              const legendColors = [
                { fill: 'rgba(255, 99, 99, 0.7)',    stroke: 'rgba(255, 99, 99, 1)' },     // Max - light red
                { fill: 'rgba(255, 255, 255, 0.9)',  stroke: 'rgb(255, 255, 255)' },        // Avg - white
                { fill: 'rgba(102, 187, 106, 0.7)',  stroke: 'rgba(102, 187, 106, 1)' },   // Min - light green
                { fill: 'rgba(255, 0, 0, 0.5)',      stroke: 'rgb(255, 0, 0)' }             // Battery - red
              ];
              return chart.data.datasets
                .map((ds, i) => ({
                  text: ds.label,
                  fillStyle: legendColors[i].fill,
                  strokeStyle: legendColors[i].stroke,
                  lineWidth: 2,
                  hidden: !!ds.hidden,
                  index: i,
                  datasetIndex: i
                }))
                .filter(item => !item.hidden);
            }
          }
        },
        tooltip: {
          mode: 'index',
          intersect: false,
          callbacks: {
            label: function(context) {
              if (context.datasetIndex <= 2) {
                // Power datasets - show in visual order: max, avg, min
                const datasetLabel = context.dataset.label;
                const value = context.parsed.y.toFixed(2);
                return `${datasetLabel}: ${value} W`;
              } else {
                // Battery events
                const event = context.raw.event;
                if (event) {
                  return [
                    `Battery Event`,
                    `Duration: ${formatDuration(event.durationSeconds)}`,
                    `Battery Drop: ${event.batteryCapacityDropPercent.toFixed(1)}%`
                  ];
                }
                return 'Battery Event';
              }
            },
            beforeBody: function(tooltipItems) {
              // Sort tooltip items to ensure order: Max (0), Avg (1), Min (2)
              tooltipItems.sort((a, b) => a.datasetIndex - b.datasetIndex);
            }
          }
        },
        zoom: {
          zoom: {
            wheel: {
              enabled: true
            },
            pinch: {
              enabled: true
            },
            mode: 'x'
          },
          pan: {
            enabled: true,
            mode: 'x'
          }
        }
      },
      scales: {
        x: {
          type: 'time',
          time: {
            tooltipFormat: 'PPpp',
            displayFormats: {
              hour: 'HH:mm',
              day: 'MMM d',
              week: 'MMM d',
              month: 'MMM yyyy'
            }
          },
          title: {
            display: true,
            text: 'Time'
          }
        },
        y: {
          type: 'linear',
          position: 'left',
          title: {
            display: true,
            text: 'Power (Watts)'
          },
          beginAtZero: true
        },
        y1: {
          type: 'linear',
          position: 'right',
          display: false,
          min: 0,
          max: 1,
          grid: {
            drawOnChartArea: false
          }
        }
      }
    }
  });
}

function updateChart(metricsData, eventsData) {
  if (!state.chart) return;

  // Prepare power datasets (min, avg, max)
  // Handle both raw metrics (timestamp, outputPowerWatts) and aggregated metrics (bucketStart, avgOutputPowerWatts, minOutputPowerWatts, maxOutputPowerWatts)

  // Detect if we have aggregated data with min/max
  const hasMinMax = metricsData.length > 0 &&
    (metricsData[0].minOutputPowerWatts !== undefined || metricsData[0].maxOutputPowerWatts !== undefined);

  // For raw metrics (1-minute intervals), all three datasets use the same value (no range)
  // For aggregated metrics, use respective min/avg/max values
  const maxData = metricsData.map(metric => ({
    x: new Date(metric.timestamp || metric.bucketStart),
    y: parseFloat(metric.maxOutputPowerWatts || metric.outputPowerWatts || metric.avgOutputPowerWatts)
  }));

  const avgData = metricsData.map(metric => ({
    x: new Date(metric.timestamp || metric.bucketStart),
    y: parseFloat(metric.outputPowerWatts || metric.avgOutputPowerWatts)
  }));

  const minData = metricsData.map(metric => ({
    x: new Date(metric.timestamp || metric.bucketStart),
    y: parseFloat(metric.minOutputPowerWatts || metric.outputPowerWatts || metric.avgOutputPowerWatts)
  }));

  // Update dataset labels and visibility based on data type
  if (hasMinMax) {
    // Aggregated data - show all three with proper labels
    state.chart.data.datasets[0].label = 'Maximum Power';
    state.chart.data.datasets[1].label = 'Average Power';
    state.chart.data.datasets[2].label = 'Minimum Power';
    state.chart.data.datasets[0].hidden = false;
    state.chart.data.datasets[2].hidden = false;
  } else {
    // Raw data - hide min/max, show only average as "Power"
    state.chart.data.datasets[0].label = 'Maximum Power';
    state.chart.data.datasets[1].label = 'Power';
    state.chart.data.datasets[2].label = 'Minimum Power';
    state.chart.data.datasets[0].hidden = true;
    state.chart.data.datasets[2].hidden = true;
  }

  // Prepare battery event data
  const eventData = [];
  eventsData.forEach(event => {
    const eventStart = new Date(event.eventStart);
    const eventEnd = event.eventEnd ? new Date(event.eventEnd) : new Date();

    // Create a bar that spans the event duration
    eventData.push({
      x: eventStart,
      y: 1,
      event: event
    });

    // If event has ended, add end point
    if (event.eventEnd) {
      eventData.push({
        x: eventEnd,
        y: 1,
        event: event
      });
    }
  });

  // Update chart datasets
  state.chart.data.datasets[0].data = maxData;    // Maximum (invisible upper boundary)
  state.chart.data.datasets[1].data = avgData;    // Average (main visible line)
  state.chart.data.datasets[2].data = minData;    // Minimum (invisible lower boundary)
  state.chart.data.datasets[3].data = eventData;  // Battery events

  // Reset zoom
  state.chart.resetZoom();

  // Update chart
  state.chart.update();
}

function renderStats(metricsData, eventsData) {
  if (metricsData.length === 0) {
    elements.avgPower.textContent = 'No data';
    elements.peakPower.textContent = 'No data';
    elements.minPower.textContent = 'No data';
    elements.batteryEvents.textContent = '0';
    elements.outageTime.textContent = '0s';
    return;
  }

  // Calculate power statistics
  // Handle both raw metrics (outputPowerWatts) and aggregated metrics (avgOutputPowerWatts, maxOutputPowerWatts, minOutputPowerWatts)
  const powerValues = metricsData.map(m => parseFloat(m.outputPowerWatts || m.avgOutputPowerWatts));
  const avgPower = powerValues.reduce((sum, val) => sum + val, 0) / powerValues.length;

  // For aggregated data, use the max/min from the buckets if available
  const maxPower = metricsData[0]?.maxOutputPowerWatts
    ? Math.max(...metricsData.map(m => parseFloat(m.maxOutputPowerWatts)))
    : Math.max(...powerValues);
  const minPower = metricsData[0]?.minOutputPowerWatts
    ? Math.min(...metricsData.map(m => parseFloat(m.minOutputPowerWatts)))
    : Math.min(...powerValues);

  elements.avgPower.textContent = `${avgPower.toFixed(0)} W`;
  elements.peakPower.textContent = `${maxPower.toFixed(0)} W`;
  elements.minPower.textContent = `${minPower.toFixed(0)} W`;

  // Calculate battery event statistics
  const eventCount = eventsData.length;
  const totalOutageSeconds = eventsData.reduce((sum, event) => {
    // Calculate duration if not provided
    if (event.durationSeconds) {
      return sum + event.durationSeconds;
    } else if (event.eventStart && event.eventEnd) {
      const duration = (new Date(event.eventEnd) - new Date(event.eventStart)) / 1000;
      return sum + duration;
    }
    return sum;
  }, 0);

  elements.batteryEvents.textContent = `${eventCount} event${eventCount !== 1 ? 's' : ''}`;
  elements.outageTime.textContent = formatDuration(totalOutageSeconds);
}

// Time Range Functions
function startAutoRefresh() {
  if (state.autoRefreshTimer) clearInterval(state.autoRefreshTimer);
  state.autoRefreshTimer = setInterval(silentLoadData, 60 * 1000);
}

function setTimeRange(hours) {
  const end = new Date();
  const start = new Date(end.getTime() - (hours * 60 * 60 * 1000));

  state.timeRange = { start, end };
  state.activePresetHours = hours;

  // Update custom inputs
  elements.customStart.value = start.toISOString().slice(0, 16);
  elements.customEnd.value = end.toISOString().slice(0, 16);

  // Update active button
  elements.timeRangeBtns.forEach(btn => {
    btn.classList.remove('active');
    if (parseInt(btn.dataset.hours) === hours) {
      btn.classList.add('active');
    }
  });

  loadData();
}

function setCustomRange() {
  const start = new Date(elements.customStart.value);
  const end = new Date(elements.customEnd.value);

  // Validate
  if (!elements.customStart.value || !elements.customEnd.value) {
    showToast('Please select both start and end times.', 'warning');
    return;
  }

  if (start >= end) {
    showToast('Start time must be before end time.', 'warning');
    return;
  }

  const diffHours = (end - start) / (1000 * 60 * 60);
  if (diffHours > 2160) { // 90 days
    showToast('Maximum time range is 90 days.', 'warning');
    return;
  }

  if (diffHours < 1) {
    showToast('Minimum time range is 1 hour.', 'warning');
    return;
  }

  state.timeRange = { start, end };
  state.activePresetHours = null;

  // Remove active class from preset buttons
  elements.timeRangeBtns.forEach(btn => btn.classList.remove('active'));

  loadData();
}

// Data Loading
async function loadData() {
  if (!state.selectedDeviceId || !state.timeRange.start || !state.timeRange.end) {
    return;
  }

  showLoading();

  try {
    const [metricsData, eventsData] = await Promise.all([
      fetchMetrics(state.selectedDeviceId, state.timeRange.start, state.timeRange.end),
      fetchBatteryEvents(state.selectedDeviceId, state.timeRange.start, state.timeRange.end)
    ]);

    updateChart(metricsData, eventsData);
    renderStats(metricsData, eventsData);
  } catch (error) {
    console.error('Error loading data:', error);
    showToast('Error loading data. Please try again.', 'danger');
  } finally {
    hideLoading();
  }
}

async function silentLoadData() {
  if (!state.selectedDeviceId) return;

  // Slide the window forward for preset ranges
  if (state.activePresetHours !== null) {
    const end = new Date();
    const start = new Date(end.getTime() - (state.activePresetHours * 60 * 60 * 1000));
    state.timeRange = { start, end };
    elements.customStart.value = start.toISOString().slice(0, 16);
    elements.customEnd.value = end.toISOString().slice(0, 16);
  }

  if (!state.timeRange.start || !state.timeRange.end) return;

  try {
    const [metricsData, eventsData] = await Promise.all([
      fetchMetrics(state.selectedDeviceId, state.timeRange.start, state.timeRange.end),
      fetchBatteryEvents(state.selectedDeviceId, state.timeRange.start, state.timeRange.end)
    ]);
    updateChartSilent(metricsData, eventsData);
    renderStats(metricsData, eventsData);
  } catch (error) {
    console.error('Silent refresh error:', error);
  }
}

function updateChartSilent(metricsData, eventsData) {
  if (!state.chart) return;

  const hasMinMax = metricsData.length > 0 &&
    (metricsData[0].minOutputPowerWatts !== undefined || metricsData[0].maxOutputPowerWatts !== undefined);

  const maxData = metricsData.map(metric => ({
    x: new Date(metric.timestamp || metric.bucketStart),
    y: parseFloat(metric.maxOutputPowerWatts || metric.outputPowerWatts || metric.avgOutputPowerWatts)
  }));
  const avgData = metricsData.map(metric => ({
    x: new Date(metric.timestamp || metric.bucketStart),
    y: parseFloat(metric.outputPowerWatts || metric.avgOutputPowerWatts)
  }));
  const minData = metricsData.map(metric => ({
    x: new Date(metric.timestamp || metric.bucketStart),
    y: parseFloat(metric.minOutputPowerWatts || metric.outputPowerWatts || metric.avgOutputPowerWatts)
  }));

  const eventData = [];
  eventsData.forEach(event => {
    const eventStart = new Date(event.eventStart);
    const eventEnd = event.eventEnd ? new Date(event.eventEnd) : new Date();
    eventData.push({ x: eventStart, y: 1, event: event });
    if (event.eventEnd) eventData.push({ x: eventEnd, y: 1, event: event });
  });

  if (hasMinMax) {
    state.chart.data.datasets[0].label = 'Maximum Power';
    state.chart.data.datasets[1].label = 'Average Power';
    state.chart.data.datasets[2].label = 'Minimum Power';
    state.chart.data.datasets[0].hidden = false;
    state.chart.data.datasets[2].hidden = false;
  } else {
    state.chart.data.datasets[0].label = 'Maximum Power';
    state.chart.data.datasets[1].label = 'Power';
    state.chart.data.datasets[2].label = 'Minimum Power';
    state.chart.data.datasets[0].hidden = true;
    state.chart.data.datasets[2].hidden = true;
  }

  // Attempt an in-place slide: drop stale points from the front, push new ones at the back
  const currentAvg = state.chart.data.datasets[1].data;
  const newDatasets = [maxData, avgData, minData];
  let didSlide = false;

  if (currentAvg.length > 0 && avgData.length > 0) {
    const currentLastTime = currentAvg[currentAvg.length - 1].x.getTime();
    const newLastTime = avgData[avgData.length - 1].x.getTime();

    if (newLastTime > currentLastTime) {
      const addCount = avgData.filter(p => p.x.getTime() > currentLastTime).length;
      if (addCount > 0 && addCount < avgData.length) {
        newDatasets.forEach((ds, i) => {
          state.chart.data.datasets[i].data.splice(0, addCount);
          state.chart.data.datasets[i].data.push(...ds.slice(-addCount));
        });
        state.chart.data.datasets[3].data = eventData;
        state.chart.update();
        didSlide = true;
      }
    }
  }

  if (!didSlide) {
    state.chart.data.datasets[0].data = maxData;
    state.chart.data.datasets[1].data = avgData;
    state.chart.data.datasets[2].data = minData;
    state.chart.data.datasets[3].data = eventData;
    state.chart.update('none');
  }
}

// Event Listeners
elements.deviceSelector.addEventListener('change', (e) => {
  state.selectedDeviceId = parseInt(e.target.value);
  loadData();
});

elements.timeRangeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const hours = parseInt(btn.dataset.hours);
    setTimeRange(hours);
  });
});

elements.applyCustomRange.addEventListener('click', () => {
  setCustomRange();
});

// Window resize handler for chart responsiveness
window.addEventListener('resize', () => {
  if (state.chart) {
    state.chart.resize();
  }
});

// Initialization
async function init() {
  showLoading();

  try {
    // Initialize chart
    initChart();

    // Load devices
    await fetchDevices();

    // Set default time range (1 hour)
    setTimeRange(1);

    // Auto-refresh every minute
    startAutoRefresh();
  } catch (error) {
    console.error('Initialization error:', error);
    showToast('Failed to initialize application.', 'danger');
  } finally {
    hideLoading();
  }
}

// Start the application when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
