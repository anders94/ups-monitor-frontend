// Application State
const state = {
  selectedDeviceId: null,
  timeRange: { start: null, end: null },
  activePresetHours: null,
  autoRefreshTimer: null,
  chart: null,
  batteryChart: null,
  electricalChart: null,
  currentStatus: null,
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
  batteryChartCanvas: document.getElementById('batteryChart'),
  electricalChartCanvas: document.getElementById('electricalChart'),
  avgPower: document.getElementById('avgPower'),
  peakPower: document.getElementById('peakPower'),
  minPower: document.getElementById('minPower'),
  batteryEvents: document.getElementById('batteryEvents'),
  outageTime: document.getElementById('outageTime'),
  // Status panel
  statusLoad: document.getElementById('statusLoad'),
  statusVa: document.getElementById('statusVa'),
  statusBatteryStatus: document.getElementById('statusBatteryStatus'),
  statusCapacity: document.getElementById('statusCapacity'),
  statusBattVoltage: document.getElementById('statusBattVoltage'),
  statusBattTemp: document.getElementById('statusBattTemp'),
  statusRuntime: document.getElementById('statusRuntime'),
  statusInputV: document.getElementById('statusInputV'),
  statusOutputV: document.getElementById('statusOutputV'),
  statusOnBattery: document.getElementById('statusOnBattery'),
  statusOnLine: document.getElementById('statusOnLine'),
  statusAlarms: document.getElementById('statusAlarms'),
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

async function fetchCurrentStatus(deviceId) {
  try {
    const response = await fetch(`/api/devices/${deviceId}/status/current`);
    if (!response.ok) throw new Error('Failed to fetch current status');
    const data = await response.json();
    return data.data?.currentMetric || null;
  } catch (error) {
    console.error('Error fetching current status:', error);
    return null;
  }
}

// Status Panel
function renderStatusPanel(metric) {
  if (!metric) return;
  const fmtNum = (val, decimals = 0) => val != null ? parseFloat(val).toFixed(decimals) : '--';

  elements.statusLoad.textContent = metric.outputLoadPercent != null ? `${fmtNum(metric.outputLoadPercent)}%` : '--';
  elements.statusVa.textContent = metric.outputPowerVa != null ? `${fmtNum(metric.outputPowerVa)} VA` : '--';

  const battStatus = metric.batteryStatus || '--';
  elements.statusBatteryStatus.textContent = battStatus;
  const pillClass = battStatus === 'normal' ? 'bg-success'
    : battStatus === 'low' ? 'bg-warning text-dark'
    : battStatus === 'depleted' ? 'bg-danger'
    : 'bg-secondary';
  elements.statusBatteryStatus.className = `badge ${pillClass}`;

  elements.statusCapacity.textContent = metric.batteryCapacityPercent != null ? `${fmtNum(metric.batteryCapacityPercent)}%` : '--';
  elements.statusBattVoltage.textContent = metric.batteryVoltage != null ? `${fmtNum(metric.batteryVoltage, 1)} V` : '--';
  elements.statusBattTemp.textContent = metric.batteryTemperature != null ? `${fmtNum(metric.batteryTemperature)}°C` : '--';
  elements.statusRuntime.textContent = metric.batteryRuntimeRemainingSeconds != null
    ? formatDuration(metric.batteryRuntimeRemainingSeconds)
    : '--';

  elements.statusInputV.textContent = metric.inputVoltage != null ? `${fmtNum(metric.inputVoltage)} V` : '--';
  elements.statusOutputV.textContent = metric.outputVoltage != null ? `${fmtNum(metric.outputVoltage)} V` : '--';

  elements.statusOnBattery.className = `badge ${metric.onBattery ? 'bg-warning text-dark' : 'bg-secondary'}`;
  elements.statusOnLine.className = `badge ${metric.onLine ? 'bg-success' : 'bg-secondary'}`;
  elements.statusAlarms.className = `badge ${metric.alarmsPresent ? 'bg-danger' : 'bg-secondary'}`;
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
              enabled: true,
              modifierKey: 'ctrl'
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

function initBatteryChart() {
  const ctx = elements.batteryChartCanvas.getContext('2d');
  state.batteryChart = new Chart(ctx, {
    type: 'line',
    data: {
      datasets: [
        // Dataset 0: Max capacity (transparent, fill to avg)
        {
          label: 'Max Capacity',
          data: [],
          borderColor: 'transparent',
          backgroundColor: 'rgba(33, 150, 243, 0.2)',
          borderWidth: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: { target: '+1', above: 'rgba(33, 150, 243, 0.2)', below: 'rgba(33, 150, 243, 0.2)' },
          yAxisID: 'y',
          order: 3
        },
        // Dataset 1: Avg capacity (blue line, fill to min)
        {
          label: 'Battery Capacity',
          data: [],
          borderColor: 'rgb(33, 150, 243)',
          backgroundColor: 'rgb(33, 150, 243)',
          borderWidth: 2,
          fill: { target: '+1', above: 'rgba(33, 150, 243, 0.1)', below: 'rgba(33, 150, 243, 0.1)' },
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
          yAxisID: 'y',
          order: 1
        },
        // Dataset 2: Min capacity (transparent)
        {
          label: 'Min Capacity',
          data: [],
          borderColor: 'transparent',
          backgroundColor: 'rgba(33, 150, 243, 0.2)',
          borderWidth: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false,
          yAxisID: 'y',
          order: 2
        },
        // Dataset 3: Runtime remaining (right Y)
        {
          label: 'Runtime',
          data: [],
          borderColor: 'rgb(255, 152, 0)',
          backgroundColor: 'rgb(255, 152, 0)',
          borderWidth: 2,
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
          yAxisID: 'y2',
          order: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            generateLabels: function(chart) {
              const colors = [
                { fill: 'rgba(33, 150, 243, 0.5)', stroke: 'rgb(33, 150, 243)' },
                { fill: 'rgba(33, 150, 243, 0.5)', stroke: 'rgb(33, 150, 243)' },
                { fill: 'rgba(33, 150, 243, 0.5)', stroke: 'rgb(33, 150, 243)' },
                { fill: 'rgba(255, 152, 0, 0.5)',  stroke: 'rgb(255, 152, 0)' }
              ];
              return chart.data.datasets
                .map((ds, i) => ({
                  text: ds.label,
                  fillStyle: colors[i].fill,
                  strokeStyle: colors[i].stroke,
                  lineWidth: 2,
                  hidden: !!ds.hidden,
                  index: i,
                  datasetIndex: i
                }))
                .filter((_, i) => i === 1 || i === 3);
            }
          }
        },
        tooltip: {
          mode: 'index',
          intersect: false,
          callbacks: {
            label: function(context) {
              const i = context.datasetIndex;
              const val = context.parsed.y;
              if (val == null) return null;
              if (i === 0) return `Max: ${val.toFixed(1)}%`;
              if (i === 1) return `Capacity: ${val.toFixed(1)}%`;
              if (i === 2) return `Min: ${val.toFixed(1)}%`;
              if (i === 3) return `Runtime: ${val.toFixed(0)} min`;
              return null;
            }
          }
        },
        zoom: {
          zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' },
          pan: { enabled: true, mode: 'x' }
        }
      },
      scales: {
        x: {
          type: 'time',
          time: {
            tooltipFormat: 'PPpp',
            displayFormats: { hour: 'HH:mm', day: 'MMM d', week: 'MMM d', month: 'MMM yyyy' }
          }
        },
        y: {
          type: 'linear',
          position: 'left',
          title: { display: true, text: 'Battery Capacity (%)' },
          min: 0,
          max: 100
        },
        y2: {
          type: 'linear',
          position: 'right',
          title: { display: true, text: 'Runtime (min)' },
          beginAtZero: true,
          grid: { drawOnChartArea: false }
        }
      }
    }
  });
}

function initElectricalChart() {
  const ctx = elements.electricalChartCanvas.getContext('2d');
  state.electricalChart = new Chart(ctx, {
    type: 'line',
    data: {
      datasets: [
        // Dataset 0: Max load (transparent, fill to avg)
        {
          label: 'Max Load',
          data: [],
          borderColor: 'transparent',
          backgroundColor: 'rgba(255, 193, 7, 0.2)',
          borderWidth: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: { target: '+1', above: 'rgba(255, 193, 7, 0.2)', below: 'rgba(255, 193, 7, 0.2)' },
          yAxisID: 'y',
          order: 3
        },
        // Dataset 1: Avg load (amber line, fill to min)
        {
          label: 'Load',
          data: [],
          borderColor: 'rgb(255, 160, 0)',
          backgroundColor: 'rgb(255, 160, 0)',
          borderWidth: 2,
          fill: { target: '+1', above: 'rgba(255, 193, 7, 0.1)', below: 'rgba(255, 193, 7, 0.1)' },
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
          yAxisID: 'y',
          order: 1
        },
        // Dataset 2: Min load (transparent)
        {
          label: 'Min Load',
          data: [],
          borderColor: 'transparent',
          backgroundColor: 'rgba(255, 193, 7, 0.2)',
          borderWidth: 0,
          pointRadius: 0,
          pointHoverRadius: 0,
          fill: false,
          yAxisID: 'y',
          order: 2
        },
        // Dataset 3: Input voltage (right Y)
        {
          label: 'Input Voltage',
          data: [],
          borderColor: 'rgb(0, 188, 212)',
          backgroundColor: 'rgb(0, 188, 212)',
          borderWidth: 2,
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
          yAxisID: 'y2',
          order: 0
        },
        // Dataset 4: Output voltage (right Y, dashed)
        {
          label: 'Output Voltage',
          data: [],
          borderColor: 'rgb(156, 39, 176)',
          backgroundColor: 'rgb(156, 39, 176)',
          borderWidth: 2,
          borderDash: [5, 3],
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 5,
          yAxisID: 'y2',
          order: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          display: true,
          position: 'top',
          labels: {
            generateLabels: function(chart) {
              const colors = [
                { fill: 'rgba(255, 193, 7, 0.5)',  stroke: 'rgb(255, 160, 0)' },
                { fill: 'rgba(255, 193, 7, 0.5)',  stroke: 'rgb(255, 160, 0)' },
                { fill: 'rgba(255, 193, 7, 0.5)',  stroke: 'rgb(255, 160, 0)' },
                { fill: 'rgba(0, 188, 212, 0.5)',  stroke: 'rgb(0, 188, 212)' },
                { fill: 'rgba(156, 39, 176, 0.5)', stroke: 'rgb(156, 39, 176)' }
              ];
              return chart.data.datasets
                .map((ds, i) => ({
                  text: ds.label,
                  fillStyle: colors[i].fill,
                  strokeStyle: colors[i].stroke,
                  lineWidth: 2,
                  hidden: !!ds.hidden,
                  index: i,
                  datasetIndex: i
                }))
                .filter((_, i) => i === 1 || i === 3 || i === 4);
            }
          }
        },
        tooltip: {
          mode: 'index',
          intersect: false,
          callbacks: {
            label: function(context) {
              const i = context.datasetIndex;
              const val = context.parsed.y;
              if (val == null) return null;
              if (i === 0) return `Max Load: ${val.toFixed(1)}%`;
              if (i === 1) return `Load: ${val.toFixed(1)}%`;
              if (i === 2) return `Min Load: ${val.toFixed(1)}%`;
              if (i === 3) return `Input V: ${val.toFixed(1)} V`;
              if (i === 4) return `Output V: ${val.toFixed(1)} V`;
              return null;
            }
          }
        },
        zoom: {
          zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: 'x' },
          pan: { enabled: true, mode: 'x' }
        }
      },
      scales: {
        x: {
          type: 'time',
          time: {
            tooltipFormat: 'PPpp',
            displayFormats: { hour: 'HH:mm', day: 'MMM d', week: 'MMM d', month: 'MMM yyyy' }
          }
        },
        y: {
          type: 'linear',
          position: 'left',
          title: { display: true, text: 'Load (%)' },
          min: 0,
          max: 100
        },
        y2: {
          type: 'linear',
          position: 'right',
          title: { display: true, text: 'Voltage (V)' },
          beginAtZero: false,
          grid: { drawOnChartArea: false }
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

function updateBatteryChart(metricsData) {
  if (!state.batteryChart) return;

  const hasMinMax = metricsData.length > 0 &&
    (metricsData[0].minBatteryCapacityPercent !== undefined || metricsData[0].maxBatteryCapacityPercent !== undefined);

  const maxCap = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.maxBatteryCapacityPercent != null ? parseFloat(m.maxBatteryCapacityPercent)
       : m.batteryCapacityPercent != null ? parseFloat(m.batteryCapacityPercent)
       : m.avgBatteryCapacityPercent != null ? parseFloat(m.avgBatteryCapacityPercent) : null
  }));
  const avgCap = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.batteryCapacityPercent != null ? parseFloat(m.batteryCapacityPercent)
       : m.avgBatteryCapacityPercent != null ? parseFloat(m.avgBatteryCapacityPercent) : null
  }));
  const minCap = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.minBatteryCapacityPercent != null ? parseFloat(m.minBatteryCapacityPercent)
       : m.batteryCapacityPercent != null ? parseFloat(m.batteryCapacityPercent)
       : m.avgBatteryCapacityPercent != null ? parseFloat(m.avgBatteryCapacityPercent) : null
  }));
  const runtime = metricsData.map(m => {
    const secs = m.batteryRuntimeRemainingSeconds != null ? m.batteryRuntimeRemainingSeconds
                 : m.avgBatteryRuntimeRemainingSeconds != null ? m.avgBatteryRuntimeRemainingSeconds : null;
    return {
      x: new Date(m.timestamp || m.bucketStart),
      y: secs != null ? Math.round(secs / 60) : null
    };
  });

  if (hasMinMax) {
    state.batteryChart.data.datasets[0].label = 'Max Capacity';
    state.batteryChart.data.datasets[1].label = 'Battery Capacity';
    state.batteryChart.data.datasets[2].label = 'Min Capacity';
    state.batteryChart.data.datasets[0].hidden = false;
    state.batteryChart.data.datasets[2].hidden = false;
  } else {
    state.batteryChart.data.datasets[0].hidden = true;
    state.batteryChart.data.datasets[2].hidden = true;
    state.batteryChart.data.datasets[1].label = 'Battery Capacity';
  }

  state.batteryChart.data.datasets[0].data = maxCap;
  state.batteryChart.data.datasets[1].data = avgCap;
  state.batteryChart.data.datasets[2].data = minCap;
  state.batteryChart.data.datasets[3].data = runtime;

  state.batteryChart.resetZoom();
  state.batteryChart.update();
}

function updateElectricalChart(metricsData) {
  if (!state.electricalChart) return;

  const hasMinMax = metricsData.length > 0 &&
    (metricsData[0].minOutputLoadPercent !== undefined || metricsData[0].maxOutputLoadPercent !== undefined);

  const maxLoad = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.maxOutputLoadPercent != null ? parseFloat(m.maxOutputLoadPercent)
       : m.outputLoadPercent != null ? parseFloat(m.outputLoadPercent)
       : m.avgOutputLoadPercent != null ? parseFloat(m.avgOutputLoadPercent) : null
  }));
  const avgLoad = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.outputLoadPercent != null ? parseFloat(m.outputLoadPercent)
       : m.avgOutputLoadPercent != null ? parseFloat(m.avgOutputLoadPercent) : null
  }));
  const minLoad = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.minOutputLoadPercent != null ? parseFloat(m.minOutputLoadPercent)
       : m.outputLoadPercent != null ? parseFloat(m.outputLoadPercent)
       : m.avgOutputLoadPercent != null ? parseFloat(m.avgOutputLoadPercent) : null
  }));
  const inputV = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.inputVoltage != null ? parseFloat(m.inputVoltage)
       : m.avgInputVoltage != null ? parseFloat(m.avgInputVoltage) : null
  }));
  const outputV = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.outputVoltage != null ? parseFloat(m.outputVoltage)
       : m.avgOutputVoltage != null ? parseFloat(m.avgOutputVoltage) : null
  }));

  if (hasMinMax) {
    state.electricalChart.data.datasets[0].label = 'Max Load';
    state.electricalChart.data.datasets[1].label = 'Load';
    state.electricalChart.data.datasets[2].label = 'Min Load';
    state.electricalChart.data.datasets[0].hidden = false;
    state.electricalChart.data.datasets[2].hidden = false;
  } else {
    state.electricalChart.data.datasets[0].hidden = true;
    state.electricalChart.data.datasets[2].hidden = true;
    state.electricalChart.data.datasets[1].label = 'Load';
  }

  state.electricalChart.data.datasets[0].data = maxLoad;
  state.electricalChart.data.datasets[1].data = avgLoad;
  state.electricalChart.data.datasets[2].data = minLoad;
  state.electricalChart.data.datasets[3].data = inputV;
  state.electricalChart.data.datasets[4].data = outputV;

  state.electricalChart.resetZoom();
  state.electricalChart.update();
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
    const [metricsData, eventsData, currentMetric] = await Promise.all([
      fetchMetrics(state.selectedDeviceId, state.timeRange.start, state.timeRange.end),
      fetchBatteryEvents(state.selectedDeviceId, state.timeRange.start, state.timeRange.end),
      fetchCurrentStatus(state.selectedDeviceId)
    ]);

    state.currentStatus = currentMetric;

    updateChart(metricsData, eventsData);
    updateBatteryChart(metricsData);
    updateElectricalChart(metricsData);
    renderStats(metricsData, eventsData);
    renderStatusPanel(currentMetric);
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
    const [metricsData, eventsData, currentMetric] = await Promise.all([
      fetchMetrics(state.selectedDeviceId, state.timeRange.start, state.timeRange.end),
      fetchBatteryEvents(state.selectedDeviceId, state.timeRange.start, state.timeRange.end),
      fetchCurrentStatus(state.selectedDeviceId)
    ]);

    state.currentStatus = currentMetric;
    updateChartSilent(metricsData, eventsData);
    updateBatteryChartSilent(metricsData);
    updateElectricalChartSilent(metricsData);
    renderStats(metricsData, eventsData);
    renderStatusPanel(currentMetric);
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

function updateBatteryChartSilent(metricsData) {
  if (!state.batteryChart) return;

  const hasMinMax = metricsData.length > 0 &&
    (metricsData[0].minBatteryCapacityPercent !== undefined || metricsData[0].maxBatteryCapacityPercent !== undefined);

  const maxCap = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.maxBatteryCapacityPercent != null ? parseFloat(m.maxBatteryCapacityPercent)
       : m.batteryCapacityPercent != null ? parseFloat(m.batteryCapacityPercent)
       : m.avgBatteryCapacityPercent != null ? parseFloat(m.avgBatteryCapacityPercent) : null
  }));
  const avgCap = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.batteryCapacityPercent != null ? parseFloat(m.batteryCapacityPercent)
       : m.avgBatteryCapacityPercent != null ? parseFloat(m.avgBatteryCapacityPercent) : null
  }));
  const minCap = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.minBatteryCapacityPercent != null ? parseFloat(m.minBatteryCapacityPercent)
       : m.batteryCapacityPercent != null ? parseFloat(m.batteryCapacityPercent)
       : m.avgBatteryCapacityPercent != null ? parseFloat(m.avgBatteryCapacityPercent) : null
  }));
  const runtime = metricsData.map(m => {
    const secs = m.batteryRuntimeRemainingSeconds != null ? m.batteryRuntimeRemainingSeconds
                 : m.avgBatteryRuntimeRemainingSeconds != null ? m.avgBatteryRuntimeRemainingSeconds : null;
    return {
      x: new Date(m.timestamp || m.bucketStart),
      y: secs != null ? Math.round(secs / 60) : null
    };
  });

  state.batteryChart.data.datasets[0].hidden = !hasMinMax;
  state.batteryChart.data.datasets[2].hidden = !hasMinMax;
  state.batteryChart.data.datasets[0].data = maxCap;
  state.batteryChart.data.datasets[1].data = avgCap;
  state.batteryChart.data.datasets[2].data = minCap;
  state.batteryChart.data.datasets[3].data = runtime;
  state.batteryChart.update('none');
}

function updateElectricalChartSilent(metricsData) {
  if (!state.electricalChart) return;

  const hasMinMax = metricsData.length > 0 &&
    (metricsData[0].minOutputLoadPercent !== undefined || metricsData[0].maxOutputLoadPercent !== undefined);

  const maxLoad = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.maxOutputLoadPercent != null ? parseFloat(m.maxOutputLoadPercent)
       : m.outputLoadPercent != null ? parseFloat(m.outputLoadPercent)
       : m.avgOutputLoadPercent != null ? parseFloat(m.avgOutputLoadPercent) : null
  }));
  const avgLoad = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.outputLoadPercent != null ? parseFloat(m.outputLoadPercent)
       : m.avgOutputLoadPercent != null ? parseFloat(m.avgOutputLoadPercent) : null
  }));
  const minLoad = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.minOutputLoadPercent != null ? parseFloat(m.minOutputLoadPercent)
       : m.outputLoadPercent != null ? parseFloat(m.outputLoadPercent)
       : m.avgOutputLoadPercent != null ? parseFloat(m.avgOutputLoadPercent) : null
  }));
  const inputV = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.inputVoltage != null ? parseFloat(m.inputVoltage)
       : m.avgInputVoltage != null ? parseFloat(m.avgInputVoltage) : null
  }));
  const outputV = metricsData.map(m => ({
    x: new Date(m.timestamp || m.bucketStart),
    y: m.outputVoltage != null ? parseFloat(m.outputVoltage)
       : m.avgOutputVoltage != null ? parseFloat(m.avgOutputVoltage) : null
  }));

  state.electricalChart.data.datasets[0].hidden = !hasMinMax;
  state.electricalChart.data.datasets[2].hidden = !hasMinMax;
  state.electricalChart.data.datasets[0].data = maxLoad;
  state.electricalChart.data.datasets[1].data = avgLoad;
  state.electricalChart.data.datasets[2].data = minLoad;
  state.electricalChart.data.datasets[3].data = inputV;
  state.electricalChart.data.datasets[4].data = outputV;
  state.electricalChart.update('none');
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
  if (state.chart) state.chart.resize();
  if (state.batteryChart) state.batteryChart.resize();
  if (state.electricalChart) state.electricalChart.resize();
});

// Initialization
async function init() {
  showLoading();

  try {
    // Initialize charts
    initChart();
    initBatteryChart();
    initElectricalChart();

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
