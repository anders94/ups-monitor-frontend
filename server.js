require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const path = require('path');

const app = express();
const HOST = process.env.HOST || '127.0.0.1';
const PORT = process.env.PORT || 3000;
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:4000';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Proxy routes
// GET /api/devices
app.get('/api/devices', async (req, res) => {
  try {
    const response = await axios.get(`${BACKEND_URL}/api/v1/devices`);
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching devices:', error.message);
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch devices',
      message: error.message
    });
  }
});

// GET /api/devices/:id/metrics/power
app.get('/api/devices/:id/metrics/power', async (req, res) => {
  try {
    const { id } = req.params;
    const { start, end, bucket } = req.query;

    const response = await axios.get(
      `${BACKEND_URL}/api/v1/devices/${id}/metrics/power`,
      { params: { start, end, bucket } }
    );
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching power metrics:', error.message);
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch power metrics',
      message: error.message
    });
  }
});

// GET /api/devices/:id/status/current
app.get('/api/devices/:id/status/current', async (req, res) => {
  try {
    const { id } = req.params;
    const response = await axios.get(`${BACKEND_URL}/api/v1/devices/${id}/status/current`);
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching current status:', error.message);
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch current status',
      message: error.message
    });
  }
});

// GET /api/devices/:id/battery-events
app.get('/api/devices/:id/battery-events', async (req, res) => {
  try {
    const { id } = req.params;
    const { start, end } = req.query;

    const response = await axios.get(
      `${BACKEND_URL}/api/v1/devices/${id}/battery-events`,
      { params: { start, end } }
    );
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching battery events:', error.message);
    res.status(error.response?.status || 500).json({
      error: 'Failed to fetch battery events',
      message: error.message
    });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', backend: BACKEND_URL });
});

// SPA fallback - serve index.html for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message
  });
});

// Start server
app.listen(PORT, HOST, () => {
  console.log(`UPS Monitor Frontend running on http://${HOST}:${PORT}`);
  console.log(`Proxying API requests to ${BACKEND_URL}`);
});
