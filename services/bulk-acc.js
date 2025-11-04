// services/bulk-acc.js
const axios = require('axios');

/** Helpers */
function accGet(url, token, params) {
  return axios.get(url, { headers: { Authorization: `Bearer ${token}` }, params });
}
function accPost(url, token, body) {
  return axios.post(url, body, { headers: { Authorization: `Bearer ${token}` } });
}

// Optional: better error logs during setup
function unwrapAxiosError(err) {
  if (err.response) {
    console.error('ACC API ERROR', err.response.status, err.response.data);
  } else {
    console.error('ACC API ERROR', err.message);
  }
  throw err;
}

/* ───────── LISTS ───────── */

// Projects in an account
async function listProjectsACC(accountId, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/accounts/${accountId}/projects`;
  const { data } = await accGet(url, token, { limit: 200 }).catch(unwrapAxiosError);
  return (data?.results || data || []).map(p => ({ id: p.id, name: p.name }));
}

// Companies in an account (Account Directory)
async function listCompaniesACC(accountId, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/accounts/${accountId}/companies`;
  const { data } = await accGet(url, token, { limit: 500 }).catch(unwrapAxiosError);
  return (data?.results || data || []).map(c => ({ id: c.id, name: c.name }));
}

// Project roles are defined at the ACCOUNT level
async function listProjectRolesACC(accountId, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/accounts/${accountId}/project-roles`;
  const { data } = await accGet(url, token, { limit: 500 }).catch(unwrapAxiosError);
  return (data?.results || data || []).map(r => ({ id: r.id, name: r.name }));
}

/* ───────── ACCOUNT USER ENSURE ───────── */

async function getAccountUserByEmail(accountId, email, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/accounts/${accountId}/users`;
  const { data } = await accGet(url, token, { filterText: email, limit: 200 }).catch(unwrapAxiosError);
  const list = data?.results || data || [];
  return list.find(u => (u.email || '').toLowerCase() === String(email).toLowerCase());
}

async function createAccountUser(accountId, { email, firstName, lastName }, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/accounts/${accountId}/users`;
  const body = { email, firstName, lastName };
  const { data } = await accPost(url, token, body).catch(unwrapAxiosError);
  return data;
}

async function ensureAccountUserACC({ accountId, email, firstName, lastName }, token) {
  const found = await getAccountUserByEmail(accountId, email, token);
  if (found) return found;
  return await createAccountUser(accountId, { email, firstName, lastName }, token);
}

/* ───────── PROJECT ASSIGNMENT ───────── */

// Assign one user to a project with company/roles/products
async function assignProjectUserACC({ projectId, email, companyId, roleIds = [], products }, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/projects/${projectId}/users:assign`;

  const productsNormalized = (products && products.length ? products : ['docs:member'])
    .map(p => {
      const [key, access = 'member'] = String(p).split(':');
      return { key, access };
    });

  const body = {
    users: [{
      email,
      companyId: companyId || undefined,
      roleIds: roleIds.length ? roleIds : undefined,
      products: productsNormalized
    }]
  };

  const { data } = await accPost(url, token, body).catch(unwrapAxiosError);
  return data;
}

// Bulk import users for a project
async function importProjectUsersACC(projectId, payload, token) {
  const url = `https://developer.api.autodesk.com/construction/admin/v1/projects/${projectId}/users:import`;
  const { data } = await accPost(url, token, payload).catch(unwrapAxiosError);
  return data;
}

module.exports = {
  listProjectsACC,
  listCompaniesACC,
  listProjectRolesACC,
  ensureAccountUserACC,
  assignProjectUserACC,
  importProjectUsersACC
};
