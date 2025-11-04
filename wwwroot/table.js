// wwwroot/js/table.js
let CURRENT = { accountId: null, projectId: null, activeTab: 'PROJECT' };

function $(sel) { return document.querySelector(sel); }
function toRows(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}
async function getJSON(url) {
  const r = await fetch(url, { credentials: 'same-origin' });
  const txt = await r.text();
  let data = {};
  try { data = txt ? JSON.parse(txt) : {}; } catch(_) { data = {}; }
  if (!r.ok) throw new Error((data && data.error) || r.statusText);
  return data;
}

/* -------- PROJECT TAB ---------- */
async function loadProject(projectId) {
  const container = document.getElementById('tabProject') || document.querySelector('#tabProject');
  if (!container) return;
  container.innerHTML = '<div class="text-muted">Loading project…</div>';

  const proj = await getJSON(`/api/admin/project?projectId=${encodeURIComponent(projectId)}`);

  const html = `
    <div class="panel panel-default">
      <div class="panel-heading"><b>Project Details</b></div>
      <div class="panel-body">
        <div><b>Name:</b> ${proj.name || '-'}</div>
        <div><b>ID:</b> ${proj.id || projectId}</div>
        <div><b>Type:</b> ${proj.projectType || proj.type || '-'}</div>
        <div><b>Status:</b> ${proj.status || '-'}</div>
        <div><b>Created:</b> ${proj.createdAt || proj.created_at || '-'}</div>
        <div><b>Updated:</b> ${proj.updatedAt || proj.updated_at || '-'}</div>
      </div>
    </div>
  `;
  container.innerHTML = html;
}


function normalizeAccountId(id) {
  if (!id) return '';
  // If tree gives a DM hub id like "b.<guid>", strip the "b."
  const m = String(id).trim().match(/^b\.([0-9a-f-]{36})$/i);
  if (m) return m[1];
  // If someone passes with a leading slash, trim it
  return String(id).replace(/^\//, '');
}



/* -------- USERS TAB ---------- */
function ensureUsersTable() {
  // Create the table element if not present
  let table = document.getElementById('accTable');
  if (!table) {
    table = document.createElement('table');
    table.id = 'accTable';
    table.className = 'table-striped table-bordered table-hover';
    const holder = document.getElementById('tabUsers') || document.querySelector('#tabUsers');
    if (holder) holder.innerHTML = '', holder.appendChild(table);
  }
  return table;
}

async function loadUsers(projectId) {
  const jq = window.jQuery || window.$; // real jQuery
  const table = ensureUsersTable();

  // Show loading state
  const holder = document.getElementById('tabUsers') || document.querySelector('#tabUsers');
  if (holder) holder.innerHTML = '<div class="text-muted" style="margin:8px 0;">Loading users…</div>';
  // Re-attach table (holder may have been replaced above)
  if (holder && !holder.querySelector('#accTable')) holder.appendChild(table);

  // Fetch
  const raw = await getJSON(`/api/admin/project/users?projectId=${encodeURIComponent(projectId)}`);
  const arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.results) ? raw.results : []);
  console.log('[Users] raw length:', arr.length, 'first item:', arr[0]);

  // Map rows defensively (cover common shapes)
  const rows = arr.map(u => {
    const email = u.email || u.user?.email || u.userEmail || '';
    const name =
      u.name ||
      u.user?.name ||
      [u.user?.firstName, u.user?.lastName].filter(Boolean).join(' ') ||
      u.fullName || '';
    const company =
      u.company?.name || u.companyName || u.company?.title || '';
    const role =
      (Array.isArray(u.roles) ? u.roles.map(r => r.name || r).join(', ') : (u.role || '')) || '';
    const status = u.status || u.invitationStatus || u.state || '';
    return { id: u.id || u.userId || '', email, name, company, role, status };
  });

  // If nothing to show, display message and exit early
  if (!rows.length) {
    holder.innerHTML = '<div class="text-muted" style="margin:8px 0;">No users found for this project.</div>';
    return;
  }

  // Render with bootstrap-table if available; otherwise plain HTML
  const hasBT = jq && typeof jq.fn?.bootstrapTable === 'function';

  if (hasBT) {
    try { jq(table).bootstrapTable('destroy'); } catch (_) {}
    jq(table).bootstrapTable({
      pagination: true,
      search: true,
      pageSize: 25,
      columns: [
        { field: 'name',    title: 'Name',    sortable: true },
        { field: 'email',   title: 'Email',   sortable: true },
        { field: 'company', title: 'Company', sortable: true },
        { field: 'role',    title: 'Role(s)' },
        { field: 'status',  title: 'Status',  sortable: true }
      ],
      data: rows
    });
  } else {
    table.className = 'table table-striped table-bordered table-hover';
    table.innerHTML = `
      <thead><tr>
        <th>Name</th><th>Email</th><th>Company</th><th>Role(s)</th><th>Status</th>
      </tr></thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <td>${r.name || ''}</td>
            <td>${r.email || ''}</td>
            <td>${r.company || ''}</td>
            <td>${r.role || ''}</td>
            <td>${r.status || ''}</td>
          </tr>`).join('')}
      </tbody>`;
    // Ensure it’s in the tab pane
    if (holder && !holder.contains(table)) holder.appendChild(table);
  }

  // Clear the "Loading..." text
  if (holder) {
    const txt = holder.querySelector('.text-muted');
    if (txt) txt.remove();
  }
}


async function loadAccountProjects(accountId) {
  const container = document.getElementById('tabProject') || document.querySelector('#tabProject');
  if (!container) return;
  container.innerHTML = '<div class="text-muted">Loading projects…</div>';

  const data = await getJSON(`/api/admin/projects?accountId=${encodeURIComponent(accountId)}`);
  const rows = asArray(data).map(p => ({
    id: p.id || '',
    name: p.name || '',
    status: p.status || p.state || '',
    created: p.createdAt || p.created_at || '',
    updated: p.updatedAt || p.updated_at || ''
  }));

  // Render as a simple table (works with or without bootstrap-table)
  const jq = window.jQuery || window.$;
  const hasBT = jq && typeof jq.fn?.bootstrapTable === 'function';

  // Ensure a table element exists in the project tab
  let table = container.querySelector('table#accAccountProjects');
  if (!table) {
    container.innerHTML = '';
    table = document.createElement('table');
    table.id = 'accAccountProjects';
    table.className = 'table table-striped table-bordered table-hover';
    container.appendChild(table);
  }

  if (hasBT) {
    try { jq(table).bootstrapTable('destroy'); } catch (_) {}
    jq(table).bootstrapTable({
      pagination: true,
      search: true,
      pageSize: 25,
      columns: [
        { field: 'name',   title: 'Project', sortable: true },
        { field: 'id',     title: 'Project ID', sortable: true },
        { field: 'status', title: 'Status', sortable: true },
        { field: 'created',title: 'Created' },
        { field: 'updated',title: 'Updated' }
      ],
      data: rows
    });
  } else {
    table.innerHTML = `
      <thead><tr>
        <th>Project</th><th>Project ID</th><th>Status</th><th>Created</th><th>Updated</th>
      </tr></thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <td>${r.name}</td>
            <td>${r.id}</td>
            <td>${r.status}</td>
            <td>${r.created}</td>
            <td>${r.updated}</td>
          </tr>
        `).join('')}
      </tbody>
    `;
  }
}


// Cache any roles we see for reuse in Bulk page
try {
  const rolePairs = [];
  (Array.isArray(raw) ? raw : (raw?.results || [])).forEach(u => {
    (u.roles || []).forEach(r => {
      const id = r.id || r.oxygenId || r.roleId || '';
      const name = r.name || r.displayName || '';
      if (name) rolePairs.push({ id, name });
    });
  });
  const accountKey = (window.CURRENT && CURRENT.accountId) ? String(CURRENT.accountId) : 'default';
  const key = `acc_roles_${accountKey.replace(/^b\./,'')}`;
  const existing = JSON.parse(localStorage.getItem(key) || '[]');
  const map = new Map(existing.map(x => [x.id || x.name, x]));
  rolePairs.forEach(x => { if (!map.has(x.id || x.name)) map.set(x.id || x.name, x); });
  localStorage.setItem(key, JSON.stringify(Array.from(map.values())));
} catch (_) {}



/* -------- Public API used by main.js ---------- */
export async function refreshTable(accountId, projectId) {
  CURRENT.accountId = accountId || null;
  CURRENT.projectId = projectId || null;

  // If an ACCOUNT is selected (no project), show all projects in the account
  if (CURRENT.accountId && !CURRENT.projectId) {
    try {
      const accGuid = normalizeAccountId(CURRENT.accountId);   // <<< normalize here
      await loadAccountProjects(accGuid);
      const usr = document.getElementById('tabUsers');
      if (usr) usr.innerHTML = '<div class="text-muted">Select a project to see its users.</div>';
    } catch (e) {
      console.error('Failed to load account projects:', e);
      alert('Failed to load account projects. See console for details.');
    }
    return;
  }

  // If nothing selected at all
  if (!CURRENT.projectId) {
    const proj = document.getElementById('tabProject'); if (proj) proj.innerHTML = '<div class="text-muted">Select a project.</div>';
    const usr  = document.getElementById('tabUsers');   if (usr)  usr.innerHTML  = '<div class="text-muted">Select a project.</div>';
    return;
  }

  // Project selected: load current tab
  try {
    if (CURRENT.activeTab === 'PROJECT') await loadProject(CURRENT.projectId);
    if (CURRENT.activeTab === 'USERS')   await loadUsers(CURRENT.projectId);
  } catch (e) {
    alert('Failed to load data. See console.');
    console.error(e);
  }
}


export async function initTableTabs() {
  // Build tabs if your index.html doesn't already do it
  const tabsUl = document.getElementById('adminTableTabs');
  if (tabsUl && !tabsUl.children.length) {
    tabsUl.innerHTML = `
      <li class="active"><a href="#tabProject" data-toggle="tab">PROJECT</a></li>
      <li><a href="#tabUsers" data-toggle="tab">USERS</a></li>
    `;
  }
  // Ensure tab panes exist
  const tableDiv = document.getElementById('table') || document.body;
  if (!document.getElementById('tabProject')) {
    const pane = document.createElement('div'); pane.id = 'tabProject'; tableDiv.appendChild(pane);
  }
  if (!document.getElementById('tabUsers')) {
    const pane = document.createElement('div'); pane.id = 'tabUsers'; tableDiv.appendChild(pane);
  }

  // Wire Bootstrap tab events
  $('#adminTableTabs').addEventListener('click', (ev) => {
    const a = ev.target.closest('a'); if (!a) return;
    const label = a.textContent.trim().toUpperCase();
    if (label === 'PROJECT') CURRENT.activeTab = 'PROJECT';
    if (label === 'USERS')   CURRENT.activeTab = 'USERS';
    // allow Bootstrap to switch tab UI; then load
    setTimeout(() => {
      if (CURRENT.projectId) {
        if (CURRENT.activeTab === 'PROJECT') loadProject(CURRENT.projectId).catch(console.error);
        if (CURRENT.activeTab === 'USERS')   loadUsers(CURRENT.projectId).catch(console.error);
      }
    }, 0);
  });

  // Default view
  CURRENT.activeTab = 'PROJECT';
}
