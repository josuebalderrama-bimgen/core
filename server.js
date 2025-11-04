// server.js
const path = require('path');
const express = require('express');
const session = require('cookie-session');

const { SERVER_SESSION_SECRET, PORT } = require('./config.js');

// Routers
const auth = require('./routes/auth');
const hubs = require('./routes/hubs');
const admin = require('./routes/admin');
const bulk = require('./routes/bulk');

// Services (for middleware)
const service = require('./services/aps');

// -------------------- APP INITIALIZATION --------------------
const app = express(); // <---- must come before app.use()

app.use(express.json());
app.use(session({
  name: 'aps_session',
  secret: SERVER_SESSION_SECRET,
  httpOnly: true,
  sameSite: 'lax',
  secure: false, // set to true when running HTTPS
  maxAge: 24 * 60 * 60 * 1000 // 1 day
}));

// Serve the UI from wwwroot
app.use(express.static(path.join(__dirname, 'wwwroot')));

// -------------------- ROUTES --------------------

// Public auth routes
app.use('/api/auth', auth);

// Protected routes (need 3-legged OAuth session)
app.use('/api/hubs', service.authRefreshMiddleware, hubs);
app.use('/api/admin', service.authRefreshMiddleware, admin);
app.use('/api/bulk', service.authRefreshMiddleware, bulk);

// Health check
app.get('/healthz', (_req, res) => res.json({ ok: true }));

// -------------------- ERROR HANDLER --------------------
app.use((err, req, res, _next) => {
  console.error('ERROR:', err.stack || err);
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Server error' });
});

// -------------------- START SERVER --------------------
app.listen(PORT, () => {
  console.log(`✅ Server listening on http://localhost:${PORT}`);
});
