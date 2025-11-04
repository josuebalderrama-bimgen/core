// services/aps.js
const https = require('https');
const { SdkManagerBuilder } = require('@aps_sdk/autodesk-sdkmanager');
const { AuthenticationClient, Scopes, ResponseType } = require('@aps_sdk/authentication');
const { DataManagementClient } = require('@aps_sdk/data-management');
const { AdminClient } = require('@aps_sdk/construction-account-admin');
const {
  APS_CLIENT_ID,
  APS_CLIENT_SECRET,
  APS_CALLBACK_URL,
  APS_REGION
} = require('../config.js');

const service = module.exports = {};

// ---------- SDK CLIENTS ----------
const sdk = SdkManagerBuilder.create().build();
const authenticationClient = new AuthenticationClient(sdk);
const dataManagementClient = new DataManagementClient(sdk);
const adminClient = new AdminClient(sdk);

// ---------- 2-LEGGED AUTH ----------
let app2LO = { token: null, expiresAt: 0 };
async function get2LO() {
  if (app2LO.token && Date.now() < app2LO.expiresAt - 60000) return app2LO.token;
  const creds = await authenticationClient.getTwoLeggedToken(
    APS_CLIENT_ID,
    APS_CLIENT_SECRET,
    [Scopes.AccountRead, Scopes.AccountWrite]
  );
  app2LO = {
    token: creds.access_token,
    expiresAt: Date.now() + creds.expires_in * 1000
  };
  return app2LO.token;
}

// ---------- 3-LEGGED AUTH ----------
service.getAuthorizationUrl = () =>
  authenticationClient.authorize(
    APS_CLIENT_ID,
    ResponseType.Code,
    APS_CALLBACK_URL,
    [Scopes.DataRead, Scopes.AccountRead, Scopes.AccountWrite]
  );

service.authCallbackMiddleware = async (req, _res, next) => {
  const credentials = await authenticationClient.getThreeLeggedToken(
    APS_CLIENT_ID,
    req.query.code,
    APS_CALLBACK_URL,
    { clientSecret: APS_CLIENT_SECRET }
  );
  req.session.token = credentials.access_token;
  req.session.refresh_token = credentials.refresh_token;
  req.session.expires_at = Date.now() + credentials.expires_in * 1000;
  try {
    const info = await authenticationClient.getUserInfo(credentials.access_token);
    req.session.autodesk_id = info?.sub || null;
    req.session.user_name = info?.name || null;
  } catch (_) {}
  next();
};

service.authRefreshMiddleware = async (req, res, next) => {
  const { refresh_token, expires_at } = req.session || {};
  if (!refresh_token) return res.status(401).end();

  if (expires_at < Date.now()) {
    const cred = await authenticationClient.getRefreshToken(APS_CLIENT_ID, refresh_token, {
      clientSecret: APS_CLIENT_SECRET,
      scopes: [Scopes.DataRead, Scopes.AccountRead, Scopes.AccountWrite]
    });
    req.session.token = cred.access_token;
    req.session.refresh_token = cred.refresh_token;
    req.session.expires_at = Date.now() + cred.expires_in * 1000;
    try {
      const info = await authenticationClient.getUserInfo(cred.access_token);
      req.session.autodesk_id = info?.sub || req.session.autodesk_id || null;
      req.session.user_name = info?.name || req.session.user_name || null;
    } catch (_) {}
  }
  req.oAuthToken = {
    access_token: req.session.token,
    expires_in: Math.round((req.session.expires_at - Date.now()) / 1000)
  };
  next();
};

service.getUserProfile = async (token) => authenticationClient.getUserInfo(token.access_token);

// ---------- DATA MANAGEMENT ----------
service.getHubs = async (token) => {
  const resp = await dataManagementClient.getHubs({ accessToken: token.access_token });
  return resp.data.filter((i) => i.id.startsWith('b.'));
};

service.getProjects = async (hubId, token) => {
  const resp = await dataManagementClient.getHubProjects(hubId, { accessToken: token.access_token });
  return resp.data.filter((i) => i.attributes.extension.data.projectType === 'ACC');
};

// ---------- PAGINATION HELPER ----------
async function collectPaged(fetchPage, startOffset = 0) {
  let all = [];
  let offset = startOffset;
  while (true) {
    const resp = await fetchPage(offset);
    const items =
      Array.isArray(resp) ? resp :
      Array.isArray(resp?.results) ? resp.results :
      Array.isArray(resp?.data) ? resp.data : [];
    all = all.concat(items);
    const pg = resp?.pagination;
    if (pg && pg.limit && pg.totalResults) {
      offset += pg.limit;
      if (offset >= pg.totalResults) break;
    } else break;
  }
  return all;
}

// ---------- ACC ADMIN ----------
service.getProjectsACC = async (accountId) => {
  const accessToken = await get2LO();
  return await collectPaged((o) => adminClient.getProjects(accountId, { offset: o, accessToken }));
};

service.listCompaniesACC = async (accountId) => {
  const accessToken = await get2LO();
  return await collectPaged((o) => adminClient.getCompanies(accountId, { offset: o, accessToken }));
};

service.searchAccountUserByEmail = async (accountId, email) => {
  const accessToken = await get2LO();
  const resp = await adminClient.searchUsers(accountId, { email, limit: 1, accessToken });
  if (Array.isArray(resp?.results)) return resp.results[0] || null;
  if (Array.isArray(resp)) return resp[0] || null;
  return null;
};

service.createAccountUser = async (accountId, email, companyId) => {
  const accessToken = await get2LO();
  const body = { email };
  if (companyId) body.companyId = companyId;
  return await adminClient.createUser(accountId, body, { accessToken });
};

service.listRolesACC = async (accountId) => {
  const accessToken = await get2LO();
  const fetchPage = async (o) => adminClient.getRoles?.(accountId, { offset: o, accessToken });
  const roles = await collectPaged(fetchPage, 0);
  return roles.map(r => ({
    id: r.id || r.roleId || r.oxygenId,
    name: r.name || r.displayName || ''
  })).filter(r => r.id && r.name);
};

// ---------- SMART ROLES LOADER ----------
service.listRolesSmart = async (accountId) => {
  try {
    const roles = await service.listRolesACC(accountId);
    if (roles && roles.length) return roles;
  } catch (err) {
    console.warn('listRolesACC failed, falling back to inferRolesFromProjects', err.message);
  }

  // fallback: infer roles from users
  const projects = await service.getProjectsACC(accountId);
  const seen = new Map();
  for (const p of projects.slice(0, 5)) {
    try {
      const users = await service.getProjectUsersACC(p.id);
      for (const u of users) {
        if (Array.isArray(u.roles)) {
          for (const r of u.roles) {
            const id = r.id || r.roleId || r.oxygenId;
            const name = r.name || r.displayName || '';
            if (id && !seen.has(id)) seen.set(id, { id, name });
          }
        }
      }
    } catch (_) {}
  }
  return [...seen.values()];
};

// ---------- HTTPS POST JSON ----------
function httpsPostJSON(host, path, bodyObj, headers = {}) {
  const body = JSON.stringify(bodyObj || {});
  const opts = {
    method: 'POST',
    host,
    path,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
      ...headers
    }
  };
  return new Promise((resolve, reject) => {
    const req = https.request(opts, (res) => {
      let data = '';
      res.on('data', (d) => (data += d));
      res.on('end', () => {
        let parsed;
        try { parsed = data ? JSON.parse(data) : {}; } catch { parsed = { raw: data }; }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(parsed);
        const err = new Error(`HTTP ${res.statusCode}: ${data}`);
        err.statusCode = res.statusCode;
        err.body = parsed;
        reject(err);
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ---------- NORMALIZE USERS FOR V2 ----------
function normalizeUsersForV2(users) {
  return users.map((src) => {
    const out = { email: src.email };

    // only include valid names
    if (src.firstName && src.firstName.trim()) {
      out.firstName = src.firstName.trim();
    }
    if (src.lastName && src.lastName.trim()) {
      out.lastName = src.lastName.trim();
    }

    if (src.userId) out.userId = src.userId;
    if (src.companyId) out.companyId = src.companyId;

    // normalize roles
    const roles = Array.isArray(src.roleIds)
      ? src.roleIds
      : Array.isArray(src.roleOxygenIds)
      ? src.roleOxygenIds
      : [];
    if (roles.length) out.roleIds = roles;

    // normalize products
    let productsArray = [];
    if (Array.isArray(src.products)) {
      productsArray = src.products;
    } else if (src.productAccess && typeof src.productAccess === 'object') {
      productsArray = Object.entries(src.productAccess).map(([key, access]) => {
        let normalizedAccess = access;
        if (access === 'project_member') normalizedAccess = 'member';
        if (access === 'project_administrator' || access === 'administrator')
          normalizedAccess = 'administrator';
        return { key, access: normalizedAccess };
      });
    }

    // ensure at least one valid product
    if (!productsArray.length) {
      productsArray = [{ key: 'docs', access: 'member' }];
    }

    out.products = productsArray;
    return out;
  });
}

// ---------- IMPORT USERS ----------
service.importUsersToProjectSmart = async (projectId, users, userAutodeskId = null) => {
  const accessToken = await get2LO();
  const host = 'developer.api.autodesk.com';

  const v2Users = normalizeUsersForV2(users);
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    ...(APS_REGION ? { Region: APS_REGION } : {}),
    ...(userAutodeskId ? { 'User-Id': userAutodeskId } : {})
  };
  const path = `/construction/admin/v2/projects/${encodeURIComponent(projectId)}/users:import`;
  return await httpsPostJSON(host, path, { users: v2Users }, headers);
};

// ---------- PROJECT HELPERS ----------
service.getProjectACC = async (projectId, token) => {
  const accessToken = token?.access_token || await get2LO();
  return await adminClient.getProject(projectId, { accessToken });
};

service.getProjectUsersACC = async (projectId, token) => {
  const accessToken = token?.access_token || await get2LO();
  return await collectPaged((o) => adminClient.getProjectUsers(projectId, { offset: o, accessToken }));
};

service.createProjectACC = async (accountId, projectInfo, token) => {
  const accessToken = token?.access_token || await get2LO();
  return await adminClient.createProject(accountId, projectInfo, { accessToken });
};

service.addProjectAdminACC = async (projectId, email, token) => {
  const accessToken = token?.access_token || await get2LO();
  const userBody = {
    email,
    products: [
      { key: 'projectAdministration', access: 'administrator' },
      { key: 'docs', access: 'administrator' }
    ]
  };
  return await adminClient.assignProjectUser(projectId, userBody, { accessToken });
};
