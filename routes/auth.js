// routes/auth.js
const express = require('express');
const router = express.Router();
const svc = require('../services/aps');

// GET /api/auth/login
router.get('/login', (req, res, next) => {
  try {
    const url = svc.getAuthorizationUrl();
    res.redirect(url);
  } catch (e) { next(e); }
});

// GET /api/auth/callback
router.get('/callback', svc.authCallbackMiddleware, (req, res) => {
  res.redirect('/');
});

// GET /api/auth/logout
router.get('/logout', (req, res) => {
  req.session = null;
  res.redirect('/');
});

// GET /api/auth/profile
router.get('/profile', async (req, res) => {
  try {
    if (!req.session || !req.session.token) return res.status(401).json({ error: 'Not authenticated' });
    const profile = await svc.getUserProfile({ access_token: req.session.token });
    res.json({ name: profile?.name || profile?.email || 'User' });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to get profile' });
  }
});

module.exports = router;
