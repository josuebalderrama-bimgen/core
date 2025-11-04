// routes/hubs.js
const express = require('express');
const router = express.Router();
const svc = require('../services/aps');

// GET /api/hubs  -> list hubs (Data Management, 3LO)
router.get('/', async (req, res, next) => {
  try {
    if (!req.oAuthToken?.access_token) return res.status(401).json({ error: 'Not authenticated' });
    const hubs = await svc.getHubs(req.oAuthToken);
    res.json(hubs);
  } catch (err) { next(err); }
});

// GET /api/hubs/:hubId/projects  -> list ACC projects in hub (3LO)
router.get('/:hubId/projects', async (req, res, next) => {
  try {
    if (!req.oAuthToken?.access_token) return res.status(401).json({ error: 'Not authenticated' });
    const { hubId } = req.params;
    const projects = await svc.getProjects(hubId, req.oAuthToken);
    res.json(projects);
  } catch (err) { next(err); }
});

module.exports = router;
