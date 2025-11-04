(function () {
  // ---------- tiny DOM helpers ----------
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  // ---------- activity log ----------
  function log(line) {
    const el = $('#activity');
    if (!el) return;
    el.textContent += (el.textContent ? '\n' : '') + line;
    el.scrollTop = el.scrollHeight;
  }
  function clearLog() {
    const el = $('#activity');
    if (el) el.textContent = 'Ready.';
  }

  // ---------- http helpers ----------
  async function apiGET(url) {
    const r = await fetch(url, { credentials: 'same-origin' });
    const t = await r.text();
    let d = {};
    try { d = t ? JSON.parse(t) : {}; } catch {}
    if (!r.ok) throw new Error(d.error || r.statusText || 'Request failed');
    return d;
  }
  async function apiPOST(url, body) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body || {})
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || d.detail || r.statusText || 'Request failed');
    return d;
  }

  // ============================================================
  //  Project Access + Products (UI state)
  // ============================================================
  let currentAccessLevel = 'member'; // 'member' | 'administrator'
  const productKeys = [
    { key: 'docs',                label: 'Docs' },
    { key: 'build',               label: 'Build' },
    { key: 'designCollaboration', label: 'Design Collaboration' },
    { key: 'modelCoordination',   label: 'Model Coordination' },
    { key: 'insight',             label: 'Insight' },
    { key: 'takeoff',             label: 'Takeoff' },
    { key: 'cost',                label: 'Cost' }
  ];
  const selectedProducts = new Set();

  function initAccessControls() {
    // Radio version (#accessLevel)
    const accessLevel = $('#accessLevel');
    if (accessLevel) {
      accessLevel.addEventListener('change', (e) => {
        if (e.target && e.target.name === 'access') {
          currentAccessLevel = e.target.value === 'administrator' ? 'administrator' : 'member';
        }
      });
      // Initialize from checked radio
      const checked = accessLevel.querySelector('input[name="access"]:checked');
      if (checked) currentAccessLevel = checked.value === 'administrator' ? 'administrator' : 'member';
    }

    // Legacy button version (#accessPills)
    const pills = $('#accessPills');
    if (pills) {
      pills.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.value === 'admin' ? 'administrator' : 'member';
          currentAccessLevel = mode;
          pills.querySelectorAll('button').forEach((b) => {
            b.classList.toggle('btn-brand', b === btn);
            b.classList.toggle('btn-default', b !== btn);
          });
        });
      });
    }
  }

  function buildProductMulti() {
    const host = $('#productMulti');
    if (!host) return;
    host.innerHTML = '';
    selectedProducts.clear();

    productKeys.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-default btn-xs';
      btn.textContent = p.label;
      btn.dataset.key = p.key;
      btn.addEventListener('click', () => {
        if (selectedProducts.has(p.key)) {
          selectedProducts.delete(p.key);
          btn.classList.remove('btn-brand');
          btn.classList.add('btn-default');
        } else {
          selectedProducts.add(p.key);
          btn.classList.add('btn-brand');
          btn.classList.remove('btn-default');
        }
      });
      host.appendChild(btn);
    });

    // Default select Docs
    const def = Array.from(host.children).find((b) => b.dataset.key === 'docs');
    if (def) def.click();
  }

  function buildProductsAccess() {
    const out = {};
    if (selectedProducts.size) {
      const val = currentAccessLevel; // 'member' | 'administrator' — v2 enum
      selectedProducts.forEach((k) => (out[k] = val));
    }
    // If project admin, also grant projectAdministration automatically
    if (currentAccessLevel === 'administrator') {
      out['projectAdministration'] = 'administrator';
    }
    return Object.keys(out).length ? out : null;
  }

  // ============================================================
  //  Projects (checkbox list)
  // ============================================================
  function renderProjectsCheckboxes(projects) {
    const host = $('#projectsList');
    if (!host) return;
    host.innerHTML = '';
    projects.forEach((p) => {
      const row = document.createElement('label');
      row.className = 'project-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = p.id;
      cb.dataset.pid = p.id;
      const span = document.createElement('span');
      span.textContent = p.name || p.projectName || p.id;
      row.appendChild(cb);
      row.appendChild(span);
      host.appendChild(row);
    });
  }
  function selectAllProjects() {
    $$('#projectsList input[type=checkbox]').forEach((cb) => (cb.checked = true));
  }
  function clearProjects() {
    $$('#projectsList input[type=checkbox]').forEach((cb) => (cb.checked = false));
  }
  function getSelectedProjects() {
    return $$('#projectsList input[type=checkbox]:checked').map((cb) => cb.value);
  }

  // ============================================================
  //  Roles: cache + server load
  // ============================================================
  function prefillRolesFromCache(accountId) {
    try {
      const key = `acc_roles_${String(accountId).replace(/^b\./, '')}`;
      const cached = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(cached) && cached.length) {
        const roleSel = $('#roles');
        if (roleSel) {
          roleSel.innerHTML = '<option value="">(none)</option>';
          cached.forEach((r) => roleSel.add(new Option(r.name, r.id || '')));
        }
        const singleRoleSel = $('#singleRole');
        if (singleRoleSel) {
          singleRoleSel.innerHTML = '<option value="">(none)</option>';
          cached.forEach((r) => singleRoleSel.add(new Option(r.name, r.id || '')));
        }
        log(`Loaded ${cached.length} cached roles instantly.`);
      }
    } catch {}
  }

  // ============================================================
  //  Load Companies, Projects, Roles
  // ============================================================
  async function loadOptions() {
    clearLog();
    const accountId = $('#accountId')?.value?.trim();
    if (!accountId) {
      alert('Enter Account ID.');
      return;
    }
    prefillRolesFromCache(accountId);

    log(`Loading companies & projects for account ${accountId} ...`);
    const opts = await apiGET(`/api/bulk/options?accountId=${encodeURIComponent(accountId)}`);

    // companies (left + right)
    const companies = opts.companies || [];
    const cmp1 = $('#companies'), cmp2 = $('#singleCompany');
    if (cmp1) { cmp1.innerHTML = '<option value="">(none)</option>'; }
    if (cmp2) { cmp2.innerHTML = '<option value="">(none)</option>'; }
    companies.forEach((c) => {
      if (cmp1) cmp1.add(new Option(c.name, c.id));
      if (cmp2) cmp2.add(new Option(c.name, c.id));
    });

    // projects (checkboxes)
    const projects = opts.projects || [];
    renderProjectsCheckboxes(projects);

    // roles (overwrite cache list with server result)
    const roles = opts.roles || [];
    const roleSel = $('#roles');
    if (roleSel) {
      roleSel.innerHTML = '<option value="">(none)</option>';
      roles.forEach((r) => roleSel.add(new Option(r.name, r.id)));
    }
    const singleRoleSel = $('#singleRole');
    if (singleRoleSel) {
      singleRoleSel.innerHTML = '<option value="">(none)</option>';
      roles.forEach((r) => singleRoleSel.add(new Option(r.name, r.id)));
    }

    // persist roles in cache for instant next loads
    try {
      const key = `acc_roles_${String(accountId).replace(/^b\./, '')}`;
      localStorage.setItem(key, JSON.stringify(roles));
    } catch {}

    log(`Loaded ${companies.length} companies, ${projects.length} projects${roles.length ? `, ${roles.length} roles` : ''}.`);
  }

  // ============================================================
  //  CSV / XLSX
  // ============================================================
  async function parseFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.csv')) {
      const text = await file.text();
      const rows = text.split(/\r?\n/).filter(Boolean).map((r) => r.split(','));
      const header = (rows.shift() || []).map((h) => h.trim().toLowerCase());
      const idx = {
        email: header.indexOf('email'),
        company_name: header.indexOf('company_name'),
        role_id: header.indexOf('role_id'),
        add_to_account: header.indexOf('add_to_account')
      };
      return rows
        .map((cols) => ({
          email: (cols[idx.email] || '').trim(),
          company_name: idx.company_name > -1 ? (cols[idx.company_name] || '').trim() : '',
          role_id: idx.role_id > -1 ? (cols[idx.role_id] || '').trim() : '',
          add_to_account: idx.add_to_account > -1 ? /true|1|yes/i.test(cols[idx.add_to_account]) : false
        }))
        .filter((r) => r.email);
    } else {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json(ws, { defval: '' });
      return json
        .map((r) => ({
          email: String(r.email || '').trim(),
          company_name: String(r.company_name || '').trim(),
          role_id: String(r.role_id || '').trim(),
          add_to_account: String(r.add_to_account || '')
            ? /true|1|yes/i.test(String(r.add_to_account).toLowerCase())
            : false
        }))
        .filter((r) => r.email);
    }
  }

  function getCompanyId() {
    return $('#singleCompany')?.value || $('#companies')?.value || null;
  }
  function getSelectedRoleId() {
    return $('#singleRole')?.value || $('#roles')?.value || '';
  }

  // ============================================================
  //  Submissions
  // ============================================================
  async function addSingle() {
    clearLog();
    const accountId = $('#accountId')?.value?.trim();
    const email = $('#singleEmail')?.value?.trim();
    if (!accountId || !email) {
      alert('Enter account ID and email.');
      return;
    }

    const projectIds = getSelectedProjects();
    const roleId = getSelectedRoleId();
    const productAccess = buildProductsAccess();

    const payload = {
      accountId,
      emails: [email],
      addToAccount: $('#chkAddToAccount')?.checked || false,
      companyId: getCompanyId(),
      roleIds: roleId ? [roleId] : [],
      productAccess,
      projectIds: projectIds.length ? projectIds : null,
      dryRun: $('#dryRun')?.checked || false
    };

    log(`Submitting single import: ${JSON.stringify(payload, null, 2)}`);
    const result = await apiPOST('/api/bulk/import', payload);
    log(JSON.stringify(result, null, 2));
  }

  async function processCsv() {
    clearLog();
    const file = $('#fileCsv')?.files?.[0];
    if (!file) { alert('Choose a CSV/XLSX file.'); return; }
    const rows = await parseFile(file);
    if (!rows.length) { alert('No rows found.'); return; }

    const accountId = $('#accountId')?.value?.trim();
    if (!accountId) { alert('Enter account ID.'); return; }

    const projectIds = getSelectedProjects();
    const roleIdGlobal = $('#roles')?.value || '';
    const productAccess = buildProductsAccess();

    const payload = {
      accountId,
      emails: rows.map((r) => r.email),
      addToAccount: rows.some((r) => r.add_to_account === true),
      companyId: null, // CSV company mapping not implemented (scope-wide company preferred)
      roleIds: roleIdGlobal ? [roleIdGlobal] : [],
      productAccess,
      projectIds: projectIds.length ? projectIds : null,
      dryRun: $('#dryRun')?.checked || false
    };

    log(`Submitting CSV import seed: ${JSON.stringify(payload, null, 2)}`);
    const result = await apiPOST('/api/bulk/import', payload);
    log(JSON.stringify(result, null, 2));
  }

  function downloadTemplate() {
    const csv = 'email,company_name,role_id,add_to_account\nuser1@company.com,,,\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'bulk_template.csv';
    a.click();
  }

  // ============================================================
  //  Wire up
  // ============================================================
  document.addEventListener('DOMContentLoaded', () => {
    try {
      initAccessControls();
      buildProductMulti();

      $('#btnLoad')?.addEventListener('click', () => loadOptions().catch((e) => log('Error: ' + e.message)));
      $('#btnSelectAllProjects')?.addEventListener('click', selectAllProjects);
      $('#btnClearProjects')?.addEventListener('click', clearProjects);

      $('#btnAddSingle')?.addEventListener('click', () => addSingle().catch((e) => log('Error: ' + e.message)));
      $('#btnProcessCsv')?.addEventListener('click', () => processCsv().catch((e) => log('Error: ' + e.message)));
      $('#btnTemplate')?.addEventListener('click', downloadTemplate);

      // Optional: prefill accountId from query param
      const m = location.search.match(/[?&]accountId=([0-9a-f-]{36})/i);
      if (m) $('#accountId').value = m[1];
    } catch (err) {
      console.error('Init error', err);
      log('Init error: ' + (err.message || err));
    }
  });
})();
