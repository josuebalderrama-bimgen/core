// routes/admin.js
const express = require('express');
const router = express.Router();
const svc = require('../services/aps');

// GET /api/admin/projects?accountId=...
router.get('/projects', async (req, res, next) => {
  try {
    const { accountId } = req.query;
    if (!accountId) return res.status(400).json({ error: 'accountId is required' });
    const projects = await svc.getProjectsACC(accountId); // 2LO inside service
    res.json(Array.isArray(projects) ? projects : (projects?.results || []));
  } catch (err) { next(err); }
});

// GET /api/admin/project?projectId=...
router.get('/project', async (req, res, next) => {
  try {
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ error: 'projectId is required' });
    const proj = await svc.getProjectACC(projectId); // 2LO fallback in service
    res.json(proj || {});
  } catch (err) { next(err); }
});

// GET /api/admin/project/users?projectId=...
router.get('/project/users', async (req, res, next) => {
  try {
    const { projectId } = req.query;
    if (!projectId) return res.status(400).json({ error: 'projectId is required' });
    const users = await svc.getProjectUsersACC(projectId); // 2LO fallback in service
    res.json(Array.isArray(users) ? users : (users?.results || []));
  } catch (err) { next(err); }
});

module.exports = router;
