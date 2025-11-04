// routes/bulk.js
const express = require('express');
const router = express.Router();
const svc = require('../services/aps');

// Normalize DM hub id "b.<guid>" to "<guid>"
function normalizeAccountId(id) {
  if (!id) return '';
  const m = String(id).trim().match(/^b\.([0-9a-f-]{36})$/i);
  return m ? m[1] : String(id).replace(/^\//, '');
}

// GET /api/bulk/options?accountId=...
router.get('/options', async (req, res, next) => {
  try {
    const raw = req.query.accountId;
    const accountId = normalizeAccountId(raw);
    if (!accountId) return res.status(400).json({ error: 'accountId is required' });

    const [companies, projects, roles] = await Promise.all([
      svc.listCompaniesACC(accountId),
      svc.getProjectsACC(accountId),
      svc.listRolesSmart(accountId)
    ]);

    res.json({ companies, projects, roles });
  } catch (err) {
    next(err);
  }
});

// POST /api/bulk/import
router.post('/import', async (req, res, next) => {
  try {
    const {
      accountId: rawAccountId,
      emails,
      addToAccount = true,
      companyId = null,
      roleIds = [],
      productAccess = null,
      projectIds = null,
      dryRun = false
    } = req.body || {};

    const accountId = normalizeAccountId(rawAccountId);
    if (!accountId || !Array.isArray(emails) || emails.length === 0) {
      return res.status(400).json({ error: 'accountId and non-empty emails[] required' });
    }

    // Target projects
    const projects =
      Array.isArray(projectIds) && projectIds.length
        ? projectIds.map(id => ({ id }))
        : await svc.getProjectsACC(accountId);

    const results = {
      createdAccountUsers: [],
      existingAccountUsers: [],
      projectImports: [],
      warnings: []
    };

    // Resolve or create account users
    const resolvedUsers = [];
    for (const email of emails) {
      const found = await svc.searchAccountUserByEmail(accountId, email);
      if (found) {
        resolvedUsers.push({ email, userId: found.id, autodeskId: found.autodeskId, status: 'existing' });
        results.existingAccountUsers.push(email);
      } else if (addToAccount) {
        if (dryRun) {
          resolvedUsers.push({ email, userId: null, autodeskId: null, status: 'would_create' });
          results.createdAccountUsers.push(email);
        } else {
          const created = await svc.createAccountUser(accountId, email, companyId);
          resolvedUsers.push({ email, userId: created.id, autodeskId: created.autodeskId, status: 'created' });
          results.createdAccountUsers.push(email);
        }
      } else {
        results.warnings.push(`Skipped non-existent account user ${email} (addToAccount=false).`);
      }
    }

    // Build v2-style items (converter will handle v1 if needed)
    const toImportItem = (u) => ({
      email: u.email,
      companyId: companyId || undefined,
      roleOxygenIds: roleIds && roleIds.length ? roleIds : undefined,
      products: productAccess || undefined
    });

    // Chunk helper (<=200 per call)
    const chunk = (arr, size) => {
      const out = [];
      for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
      return out;
    };
    const userChunks = chunk(resolvedUsers.map(toImportItem), 200);

    // Acting user Autodesk ID (for 2LO user impersonation)
    let actingUserId = req.session?.autodesk_id || null;
    if (!actingUserId && req.oAuthToken?.access_token) {
      try {
        const info = await svc.getUserProfile({ access_token: req.oAuthToken.access_token });
        actingUserId = info?.sub || null;
      } catch (_) {}
    }

    for (const proj of projects) {
      for (const payload of userChunks) {
        if (dryRun) {
          results.projectImports.push({
            projectId: proj.id,
            added: payload.map(p => p.email),
            dryRun: true
          });
        } else {
          const apiResult = await svc.importUsersToProjectSmart(proj.id, payload, actingUserId);
          results.projectImports.push({
            projectId: proj.id,
            added: payload.map(p => p.email),
            apiResult
          });
        }
      }
    }

    res.json(results);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
