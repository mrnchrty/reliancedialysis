// Administrator Panel — users, staff roles, system/machine configuration, analytics and audit logs.
// Sensitive account operations use the secure admin-accounts Edge Function or protected RPCs.
import {
  $, $$, esc, formatDate, formatDateTime, shortId, badge,
  manilaTodayISO, addDays, parseISODate, selectField, inputField, textareaField,
  checkboxField, formData, keepSearchFocus
} from '../core/dom.js';
import { getSupabase, rpc, invokeAdminAccounts } from '../core/supabase.js';
import { guardRole } from '../core/auth.js';
import { setupPanel } from '../core/layout.js';
import { slotDisplay, prettyDocumentType, configTimeSlots, WEEKDAY_NAMES } from '../core/forms.js';
import { lineChart, barChart, horizontalBars, donutChart, chartCard } from '../core/charts.js';
import {
  toast, openModal, confirmDialog, renderTable, renderKeyValue, rawHtml,
  renderSectionHeader, renderStatCard, validateForm, setFormMessage, withButton, showLoading
} from '../core/ui.js';
import { printAnalyticsReport, downloadAnalyticsCSV, downloadAuditCSV, printAuditReport } from '../core/reports.js';
import { monthRanges, overviewRate } from './analytics-overview.js';
import { printReport } from '../core/ui.js';
import { renderEmailWorkspace, staffEmailTemplates } from '../core/email-workspace.js';

const SIDEBAR = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'user-management', label: 'User Management', icon: '◉' },
  { id: 'staff-management-and-roles', label: 'Staff Management and Roles', icon: '♟' },
  { id: 'system-configuration', label: 'System Configuration', icon: '⚙' },
  { id: 'analytics-and-reports', label: 'Analytics and Reports', icon: '▥' },
  { id: 'audit-logs', label: 'Audit Logs', icon: '▧' },
  { id: 'email', label: 'Email', icon: '✉' }
];

const PERMISSION_LABELS = {
  verify_documents: 'Verify documents',
  manage_appointments: 'Manage appointments',
  manage_machines: 'Manage machines',
  record_sessions: 'Record sessions',
  release_records: 'Release records'
};

async function selectOrThrow(builder) {
  const { data, error } = await builder;
  if (error) throw new Error(error.message);
  return data || [];
}

function roleLabel(role) {
  return role === 'super_admin' ? 'Administrator' : role === 'staff' ? 'Staff' : 'Patient';
}

async function loadUsers() {
  try {
    const result = await invokeAdminAccounts('list_users', { page: 1, per_page: 500 });
    return { users: result.users || [], source: 'Active patient and staff accounts' };
  } catch {
    const client = await getSupabase();
    const [patients, staff] = await Promise.all([
      selectOrThrow(client.from('patients').select('patient_id,user_id,email,full_name,contact_number,account_status,created_at').order('full_name')),
      selectOrThrow(client.from('staff').select('staff_id,user_id,email,full_name,position,role,contact_number,account_status,permissions,created_at').order('full_name'))
    ]);
    const map = new Map();
    for (const p of patients) map.set(p.user_id, { user_id: p.user_id, email: p.email, full_name: p.full_name, role: 'patient', account_status: p.account_status, contact_number: p.contact_number, patient_id: p.patient_id, staff_id: null, position: null, permissions: null, registration_date: p.created_at });
    for (const s of staff) {
      const existing = map.get(s.user_id) || {};
      map.set(s.user_id, { ...existing, user_id: s.user_id, email: s.email, full_name: s.full_name, role: s.role, account_status: s.account_status, contact_number: s.contact_number, patient_id: existing.patient_id || null, staff_id: s.staff_id, position: s.position, permissions: s.permissions, registration_date: s.created_at });
    }
    return { users: [...map.values()], source: 'Active patient and staff directory' };
  }
}

async function openCreateStaffModal(api, reload) {
  const modal = openModal({
    title: 'Create staff account',
    subtitle: 'Creates a new staff login account and protected staff profile record.',
    content: `<form id="create-staff-form" novalidate><div class="form-grid">
      ${inputField({ name: 'email', label: 'Email address', type: 'email', required: true, autocomplete: 'email' })}
      ${inputField({ name: 'password', label: 'Temporary password', type: 'password', required: true, autocomplete: 'new-password', hint: 'At least 8 characters. Share securely and ask the staff member to change it.' })}
      ${inputField({ name: 'full_name', label: 'Full name', required: true })}
      ${inputField({ name: 'position', label: 'Position', required: true, placeholder: 'e.g. Dialysis Nurse' })}
      ${selectField({ name: 'role', label: 'Protected role', options: [{ value: 'staff', label: 'Staff' }, { value: 'super_admin', label: 'Administrator' }], value: 'staff', required: true })}
      ${inputField({ name: 'contact_number', label: 'Contact number', required: false })}
      <div class="form-field span-2"><label>Permissions</label><div class="checkbox-grid">${Object.entries(PERMISSION_LABELS).map(([key, label]) => `<label><input type="checkbox" name="permissions" value="${key}" checked /> <span>${label}</span></label>`).join('')}</div></div>
    </div></form>`,
    actions: [
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: 'Create staff account', class: 'btn-primary', close: false,
        onClick: async (apiModal) => {
          const form = $('#create-staff-form', apiModal.body);
          if (!validateForm(form)) return false;
          const data = formData(form);
          const permissions = Object.fromEntries(Object.keys(PERMISSION_LABELS).map((key) => [key, Array.isArray(data.permissions) ? data.permissions.includes(key) : data.permissions === key]));
          try {
            await invokeAdminAccounts('create_staff', {
              email: String(data.email || '').trim(),
              password: String(data.password || ''),
              full_name: String(data.full_name || '').trim(),
              position: String(data.position || '').trim(),
              role: data.role,
              contact_number: String(data.contact_number || '').trim() || null,
              permissions
            });
            toast('Staff account created. Share the temporary password securely.', 'success');
            apiModal.close();
            await reload();
          } catch (error) { setFormMessage(form, error.message, 'error'); }
          return false;
        }
      }
    ]
  });
  return modal;
}

async function openAssignRoleModal(user, api, reload) {
  const modal = openModal({
    title: 'Assign authorized role',
    subtitle: `${user.full_name || user.email} · ${user.email}`,
    content: `<form id="assign-role-form" novalidate><div class="form-grid">
      ${selectField({ name: 'role', label: 'New role', options: [{ value: 'patient', label: 'Patient' }, { value: 'staff', label: 'Staff' }, { value: 'super_admin', label: 'Administrator' }], value: user.role, required: true })}
      ${inputField({ name: 'position', label: 'Position (staff roles)', value: user.position || 'Dialysis Nurse', required: false })}
    </div><p class="field-hint">Roles are stored in protected STAFF/PATIENTS records, never in frontend metadata. Self-demotion is prevented.</p></form>`,
    actions: [
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: 'Assign role', class: 'btn-primary', close: false,
        onClick: async (apiModal) => {
          const form = $('#assign-role-form', apiModal.body);
          if (!validateForm(form)) return false;
          const data = formData(form);
          try {
            await invokeAdminAccounts('set_role', { user_id: user.user_id, role: data.role, position: String(data.position || '').trim() || 'Dialysis Nurse' });
            toast('Authorized role updated.', 'success');
            apiModal.close();
            await reload();
          } catch (error) { setFormMessage(form, error.message, 'error'); }
          return false;
        }
      }
    ]
  });
  return modal;
}

async function renderDashboard(container, api) {
  showLoading(container, 'Loading administrator dashboard…');
  const stats = await rpc('get_admin_dashboard_stats');
  const total = Number(stats.total_appointments || 0);
  const missed = Number(stats.missed_appointments || 0);
  const missedRate = total ? ((missed / total) * 100).toFixed(1) : '0.0';
  const history = (stats.recent_activities || []).filter((r) => r.module === 'Appointments').slice(0, 5);
  const historyHtml = history.length
    ? `<ol class="dash-history">${history.map((r, i) => `<li><div class="dash-history-title"><strong>${esc(r.activity)}</strong>${i === 0 ? '<span class="dash-current">Current</span>' : ''}</div><small>${esc(formatDateTime(r.created_at))}${r.actor ? ` · ${esc(r.actor)}` : ''}</small></li>`).join('')}</ol>`
    : '<p class="muted">No appointment activity recorded yet.</p>';
  container.innerHTML = `
    ${renderSectionHeader({ eyebrow: 'Administrator', title: 'Dashboard', subtitle: 'Appointment status, attendance and recent status history.', actions: '<button type="button" class="btn btn-primary" data-nav="analytics-and-reports">Analytics and Reports</button><button type="button" class="btn btn-secondary" data-nav="audit-logs">Audit Logs</button>' })}
    <div class="panel-stack">
      <div class="panel-grid three">
        ${renderStatCard({ label: 'Appointments', value: total, note: 'Recorded requests' })}
        ${renderStatCard({ label: 'Completed sessions', value: stats.completed_sessions ?? 0, note: 'Recorded dialysis sessions', tone: 'green' })}
        ${renderStatCard({ label: 'Missed attendance', value: missed, note: `${missedRate}% of ${total} recorded`, tone: 'red' })}
      </div>
      <div class="chart-grid">
        <section class="card">
          <div class="card-header"><div><h2>Appointment status</h2><p>Current status of recorded appointments.</p></div></div>
          ${donutChart({ items: [
            { label: 'Pending', value: stats.pending ?? 0, color: '#b7791f' },
            { label: 'Confirmed', value: stats.confirmed ?? 0, color: '#16875a' },
            { label: 'Under review', value: stats.under_review ?? 0, color: '#7c3aed' }
          ] })}
        </section>
        <section class="card">
          <div class="card-header"><div><h2>Status history</h2><p>Most recent appointment activity from the audit log.</p></div></div>
          ${historyHtml}
        </section>
      </div>
    </div>`;
  $$('[data-nav]', container).forEach((button) => button.addEventListener('click', () => api.navigate(button.dataset.nav)));
}


async function renderUserManagement(container, api) {
  showLoading(container, 'Loading users…');
  let loaded = await loadUsers();
  const state = { search: '', role: '', status: '' };
  function filtered() {
    const needle = state.search.trim().toLowerCase();
    return loaded.users.filter((u) => {
      if (state.role && u.role !== state.role) return false;
      if (state.status && u.account_status !== state.status) return false;
      if (!needle) return true;
      return `${u.full_name || ''} ${u.email || ''} ${u.user_id} ${roleLabel(u.role)} ${u.position || ''}`.toLowerCase().includes(needle);
    });
  }
  function render() {
    const rows = filtered();
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Administrator', title: 'User Management', subtitle: loaded.source, actions: `<button type="button" class="btn btn-primary" data-create-staff>Create staff account</button>` })}
      <div class="panel-stack">
        <section class="card">
          <div class="toolbar">
            <div class="form-field"><label for="user-search">Search</label><input id="user-search" type="search" value="${esc(state.search)}" placeholder="Name, email, user ID or position" /></div>
            <div class="form-field"><label for="user-role">Role</label><select id="user-role"><option value="">All roles</option><option value="patient" ${state.role === 'patient' ? 'selected' : ''}>Patient</option><option value="staff" ${state.role === 'staff' ? 'selected' : ''}>Staff</option><option value="super_admin" ${state.role === 'super_admin' ? 'selected' : ''}>Administrator</option></select></div>
            <div class="form-field"><label for="user-status">Status</label><select id="user-status"><option value="">All statuses</option><option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option><option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option></select></div>
          </div>
          ${renderTable({
            columns: [
              { label: 'User', render: (u) => `<strong>${esc(u.full_name || '—')}</strong><small class="field-hint">${esc(u.email || '')}</small>` },
              { label: 'User ID', render: (u) => esc(shortId(u.user_id)) },
              { label: 'Role', render: (u) => badge(roleLabel(u.role)) },
              { label: 'Status', render: (u) => badge(u.account_status) },
              { label: 'Position', render: (u) => esc(u.position || '—') },
              { label: 'Registered', render: (u) => esc(formatDateTime(u.registration_date || u.created_at)) },
              { label: 'Actions', className: 'actions', render: (u) => `<button type="button" class="btn btn-secondary btn-small" data-assign-role="${esc(u.user_id)}">Assign role</button><button type="button" class="btn btn-ghost btn-small" data-set-status="${esc(u.user_id)}">${u.account_status === 'Active' ? 'Deactivate' : 'Activate'}</button>` }
            ],
            rows,
            emptyTitle: 'No users match',
            emptyMessage: 'Adjust role, status or search filters.'
          })}
        </section>
      </div>`;
    $('#user-search', container)?.addEventListener('input', (event) => { state.search = event.target.value; keepSearchFocus(container, render); });
    $('#user-role', container)?.addEventListener('change', (event) => { state.role = event.target.value; render(); });
    $('#user-status', container)?.addEventListener('change', (event) => { state.status = event.target.value; render(); });
    $('[data-create-staff]', container)?.addEventListener('click', async () => {
      await openCreateStaffModal(api, async () => { loaded = await loadUsers(); render(); });
    });
    $$('[data-assign-role]', container).forEach((button) => button.addEventListener('click', async () => {
      const user = loaded.users.find((u) => u.user_id === button.dataset.assignRole);
      if (user) await openAssignRoleModal(user, api, async () => { loaded = await loadUsers(); render(); });
    }));
    $$('[data-set-status]', container).forEach((button) => button.addEventListener('click', async () => {
      const user = loaded.users.find((u) => u.user_id === button.dataset.setStatus);
      if (!user) return;
      const next = user.account_status === 'Active' ? 'Inactive' : 'Active';
      const result = await confirmDialog({ title: `${next === 'Active' ? 'Activate' : 'Deactivate'} account?`, message: `${next === 'Active' ? 'Activate' : 'Deactivate'} ${user.full_name || user.email}? This updates protected role and account access status.`, confirmLabel: next, danger: next === 'Inactive' });
      if (!result) return;
      try {
        await invokeAdminAccounts('set_status', { user_id: user.user_id, status: next });
        toast(`Account ${next === 'Active' ? 'activated' : 'deactivated'}.`, 'success');
        loaded = await loadUsers();
        render();
      } catch (error) { toast(error.message, 'error'); }
    }));
  }
  render();
}

async function renderStaffManagement(container, api) {
  showLoading(container, 'Loading staff records…');
  const client = await getSupabase();
  let staff = await selectOrThrow(client.from('staff').select('*').order('full_name'));
  const state = { search: '', role: '', status: '' };
  function filtered() {
    const needle = state.search.trim().toLowerCase();
    return staff.filter((s) => {
      if (state.role && s.role !== state.role) return false;
      if (state.status && s.account_status !== state.status) return false;
      if (!needle) return true;
      return `${s.full_name} ${s.email || ''} ${s.position} ${roleLabel(s.role)}`.toLowerCase().includes(needle);
    });
  }
  function permissionSummary(permissions = {}) {
    const enabled = Object.entries(PERMISSION_LABELS).filter(([key]) => permissions?.[key]).map(([, label]) => label);
    return enabled.length ? enabled.join(', ') : 'No permissions enabled';
  }
  function render() {
    const rows = filtered();
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Administrator', title: 'Staff Management and Roles', subtitle: 'Roles and permissions control what each staff account can do.', actions: '<button type="button" class="btn btn-primary" data-create-staff>Add staff</button>' })}
      <div class="panel-stack">
        <section class="card">
          <div class="toolbar">
            <div class="form-field"><label for="staff-search">Search</label><input id="staff-search" type="search" value="${esc(state.search)}" placeholder="Name, email or position" /></div>
            <div class="form-field"><label for="staff-role">Role</label><select id="staff-role"><option value="">All roles</option><option value="staff" ${state.role === 'staff' ? 'selected' : ''}>Staff</option><option value="super_admin" ${state.role === 'super_admin' ? 'selected' : ''}>Administrator</option></select></div>
            <div class="form-field"><label for="staff-status">Status</label><select id="staff-status"><option value="">All statuses</option><option value="Active" ${state.status === 'Active' ? 'selected' : ''}>Active</option><option value="Inactive" ${state.status === 'Inactive' ? 'selected' : ''}>Inactive</option></select></div>
          </div>
          ${renderTable({
            columns: [
              { label: 'Staff', render: (s) => `<strong>${esc(s.full_name)}</strong><small class="field-hint">${esc(s.email || '')}</small>` },
              { label: 'Position', render: (s) => esc(s.position) },
              { label: 'Role', render: (s) => badge(roleLabel(s.role)) },
              { label: 'Status', render: (s) => badge(s.account_status) },
              { label: 'Contact', render: (s) => esc(s.contact_number || '—') },
              { label: 'Actions', className: 'actions', render: (s) => `<button type="button" class="btn btn-secondary btn-small" data-edit-staff="${esc(s.staff_id)}">Edit</button>` }
            ],
            rows,
            emptyTitle: 'No staff records match',
            emptyMessage: 'Adjust filters or create a staff account from User Management.'
          })}
        </section>
      </div>`;
    $('#staff-search', container)?.addEventListener('input', (event) => { state.search = event.target.value; keepSearchFocus(container, render); });
    $('#staff-role', container)?.addEventListener('change', (event) => { state.role = event.target.value; render(); });
    $('#staff-status', container)?.addEventListener('change', (event) => { state.status = event.target.value; render(); });
    $('[data-create-staff]', container)?.addEventListener('click', () => openCreateStaffModal(api, async () => { staff = await selectOrThrow((await getSupabase()).from('staff').select('*').order('full_name')); render(); }));
    $$('[data-edit-staff]', container).forEach((button) => button.addEventListener('click', async () => {
      const member = staff.find((s) => s.staff_id === button.dataset.editStaff);
      if (!member) return;
      const modal = openModal({
        title: 'Edit staff record',
        subtitle: `${member.full_name} · ${member.email || ''}`,
        content: `<form id="edit-staff-form" novalidate><div class="form-grid">
          ${inputField({ name: 'full_name', label: 'Full name', value: member.full_name, required: true })}
          ${inputField({ name: 'position', label: 'Position', value: member.position, required: true })}
          ${inputField({ name: 'contact_number', label: 'Contact number', value: member.contact_number || '', required: false })}
          ${selectField({ name: 'role', label: 'Protected role', options: [{ value: 'staff', label: 'Staff' }, { value: 'super_admin', label: 'Administrator' }], value: member.role, required: true })}
          ${selectField({ name: 'account_status', label: 'Account status', options: ['Active', 'Inactive'], value: member.account_status, required: true })}
          <div class="form-field span-2"><label>Permissions</label><div class="checkbox-grid">${Object.entries(PERMISSION_LABELS).map(([key, label]) => `<label><input type="checkbox" name="permissions" value="${key}" ${member.permissions?.[key] ? 'checked' : ''} /> <span>${label}</span></label>`).join('')}</div></div>
        </div><p class="field-hint">You cannot change your own role, status or privileges.</p></form>`,
        actions: [
          { label: 'Cancel', class: 'btn-secondary' },
          {
            label: 'Save staff record', class: 'btn-primary', close: false,
            onClick: async (apiModal) => {
              const form = $('#edit-staff-form', apiModal.body);
              if (!validateForm(form)) return false;
              const data = formData(form);
              const permissions = Object.fromEntries(Object.keys(PERMISSION_LABELS).map((key) => [key, Array.isArray(data.permissions) ? data.permissions.includes(key) : data.permissions === key]));
              try {
                await invokeAdminAccounts('update_staff', {
                  staff_id: member.staff_id,
                  full_name: String(data.full_name || '').trim(),
                  position: String(data.position || '').trim(),
                  contact_number: String(data.contact_number || '').trim() || null,
                  role: data.role,
                  account_status: data.account_status,
                  permissions
                });
                toast('Staff record updated.', 'success');
                apiModal.close();
                staff = await selectOrThrow(client.from('staff').select('*').order('full_name'));
                render();
              } catch (error) { setFormMessage(form, error.message, 'error'); }
              return false;
            }
          }
        ]
      });
      return modal;
    }));
  }
  render();
}

function slotRow(slot, index) {
  return `<div class="slot-editor" data-slot-index="${index}">
    <h3>Time slot ${index + 1}</h3>
    <div class="form-grid">
      ${inputField({ name: `slot_id_${index}`, label: 'Slot ID', value: slot.id || '', required: true })}
      ${inputField({ name: `slot_label_${index}`, label: 'Label', value: slot.label || slot.id || '', required: true })}
      ${inputField({ name: `slot_display_${index}`, label: 'Display', value: slot.display || '', required: true })}
      ${inputField({ name: `slot_start_${index}`, label: 'Start time', type: 'time', value: slot.start_time || '', required: true })}
      ${inputField({ name: `slot_end_${index}`, label: 'End time', type: 'time', value: slot.end_time || '', required: true })}
    </div>
    <div class="form-actions"><button type="button" class="btn btn-ghost btn-small" data-remove-slot>Remove slot</button></div>
  </div>`;
}

async function renderSystemConfiguration(container, api) {
  showLoading(container, 'Loading system configuration…');
  let config = await rpc('get_system_config');
  let slots = configTimeSlots(config);
  const state = { slotCount: slots.length };

  function render() {
    const days = Array.isArray(config.operating_days) ? config.operating_days.map(Number) : [1, 2, 3, 4, 5, 6];
    const hours = config.operating_hours || { open: '08:00', close: '17:00' };
    const docs = Array.isArray(config.required_document_types) ? config.required_document_types : [];
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Administrator', title: 'System Configuration', subtitle: 'Operating days, hours, time slots and booking/capacity defaults. Sunday remains closed.' })}
      <form id="system-config-form" novalidate>
        <div class="panel-stack">
          <section class="card">
            <div class="card-header"><div><h2>Operating schedule</h2><p>Configuration is saved as an append-only AUDIT_LOGS snapshot; no extra config table is used.</p></div>${badge(`Version ${config.version || 1}`, 'info')}</div>
            <div class="form-grid">
              <div class="form-field span-2"><label>Operating days <span class="required" title="Required">*</span></label><div class="checkbox-grid">${[1, 2, 3, 4, 5, 6].map((d) => `<label><input type="checkbox" name="operating_days" value="${d}" ${days.includes(d) ? 'checked' : ''} /> <span>${WEEKDAY_NAMES[d]}</span></label>`).join('')}<label><input type="checkbox" disabled /> <span>Sunday (closed)</span></label></div><small class="field-error" aria-live="polite"></small></div>
              ${inputField({ name: 'open_time', label: 'Opening time', type: 'time', value: hours.open || '08:00', required: true })}
              ${inputField({ name: 'close_time', label: 'Closing time', type: 'time', value: hours.close || '17:00', required: true })}
            </div>
          </section>
          <section class="card">
            <div class="card-header"><div><h2>Time slots</h2><p>One patient per machine per time window. Slots must be within operating hours and non-overlapping.</p></div><button type="button" class="btn btn-secondary btn-small" data-add-slot>Add slot</button></div>
            <div class="panel-stack" id="slot-editors">${slots.map((slot, index) => slotRow(slot, index)).join('')}</div>
          </section>
          <section class="card">
            <div class="card-header"><div><h2>Booking and capacity defaults</h2><p>Patients per machine per day must equal the number of configured time slots.</p></div></div>
            <div class="form-grid">
              ${inputField({ name: 'patients_per_machine_per_day', label: 'Patients per machine per day', type: 'number', min: '1', value: config.patients_per_machine_per_day ?? slots.length, required: true })}
              ${inputField({ name: 'min_lead_days', label: 'Minimum lead days', type: 'number', min: '0', value: config.min_lead_days ?? 1, required: true })}
              ${inputField({ name: 'max_advance_days', label: 'Maximum advance days', type: 'number', min: '1', max: '120', value: config.max_advance_days ?? 90, required: true })}
              ${inputField({ name: 'max_open_requests', label: 'Maximum open requests', type: 'number', min: '1', value: config.max_open_requests ?? 6, required: true })}
              ${checkboxField({ name: 'allow_same_day', label: 'Allow same-day booking', checked: Boolean(config.allow_same_day) })}
              ${checkboxField({ name: 'allow_multiple_open_requests', label: 'Allow multiple open requests', checked: config.allow_multiple_open_requests !== false })}
              ${checkboxField({ name: 'require_staff_machine_assignment', label: 'Require staff machine assignment', checked: config.require_staff_machine_assignment !== false })}
              ${checkboxField({ name: 'require_verified_documents_for_confirmation', label: 'Require verified documents for confirmation', checked: config.require_verified_documents_for_confirmation !== false })}
            </div>
          </section>
          <section class="card">
            <div class="card-header"><div><h2>Required document categories</h2><p>These four categories are used by patient uploads and staff verification.</p></div></div>
            <div class="form-grid">${docs.map((doc, index) => inputField({ name: `required_doc_${index}`, label: `Category ${index + 1}`, value: doc, required: true })).join('')}</div>
          </section>
          <div class="form-actions"><button type="button" class="btn btn-secondary" data-reset-config>Reload current config</button><button type="submit" class="btn btn-primary">Save system configuration</button></div>
        </div>
      </form>`;
    $$('[data-remove-slot]', container).forEach((button) => button.addEventListener('click', () => {
      const editor = button.closest('[data-slot-index]');
      if (editor) editor.remove();
      renumberSlots();
    }));
    $('[data-add-slot]', container)?.addEventListener('click', () => {
      const holder = $('#slot-editors', container);
      const index = holder.children.length;
      holder.insertAdjacentHTML('beforeend', slotRow({ id: `Slot${index + 1}`, label: `Slot ${index + 1}`, display: '', start_time: '08:00', end_time: '11:00' }, index));
      renumberSlots();
      $$('[data-remove-slot]', holder).forEach((button) => {
        if (!button.dataset.bound) {
          button.dataset.bound = 'true';
          button.addEventListener('click', () => { button.closest('[data-slot-index]')?.remove(); renumberSlots(); });
        }
      });
    });
    $('[data-reset-config]', container)?.addEventListener('click', async () => { config = await rpc('get_system_config'); slots = configTimeSlots(config); render(); });
    $('#system-config-form', container)?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!validateForm(form)) return;
      const data = formData(form);
      const operatingDays = (data.operating_days === undefined ? [] : Array.isArray(data.operating_days) ? data.operating_days : [data.operating_days]).map(Number).sort((a, b) => a - b);
      const nextSlots = $$('[data-slot-index]', container).map((editor, index) => ({
        id: String(data[`slot_id_${index}`] || '').trim(),
        label: String(data[`slot_label_${index}`] || '').trim(),
        display: String(data[`slot_display_${index}`] || '').trim(),
        start_time: data[`slot_start_${index}`],
        end_time: data[`slot_end_${index}`],
        capacity_per_machine: 1
      }));
      const requiredDocs = [0, 1, 2, 3].map((i) => String(data[`required_doc_${i}`] || '').trim()).filter(Boolean);
      const nextConfig = {
        ...config,
        operating_days: operatingDays,
        operating_hours: { open: data.open_time, close: data.close_time },
        time_slots: nextSlots,
        patients_per_machine_per_day: Number(data.patients_per_machine_per_day),
        min_lead_days: Number(data.min_lead_days),
        max_advance_days: Number(data.max_advance_days),
        max_open_requests: Number(data.max_open_requests),
        allow_same_day: Boolean(data.allow_same_day),
        allow_multiple_open_requests: Boolean(data.allow_multiple_open_requests),
        require_staff_machine_assignment: Boolean(data.require_staff_machine_assignment),
        require_verified_documents_for_confirmation: Boolean(data.require_verified_documents_for_confirmation),
        required_document_types: requiredDocs
      };
      const button = form.querySelector('button[type="submit"]');
      await withButton(button, async () => {
        config = await rpc('update_system_config', { p_config: nextConfig });
        slots = configTimeSlots(config);
        toast('System configuration saved and audited.', 'success');
        render();
      }, { label: 'Saving…' });
    });
  }

  function renumberSlots() {
    $$('[data-slot-index]', container).forEach((editor, index) => {
      editor.dataset.slotIndex = String(index);
      editor.querySelector('h3').textContent = `Time slot ${index + 1}`;
      for (const field of editor.querySelectorAll('input')) {
        const name = field.name;
        const suffix = name.replace(/_\d+$/, '');
        field.name = `${suffix}_${index}`;
        field.id = `field-${field.name}`;
        const label = editor.querySelector(`label[for="${CSS.escape(field.id)}"]`) || field.closest('.form-field')?.querySelector('label');
        if (label) label.setAttribute('for', field.id);
      }
    });
  }

  render();
}

async function openAdminMachineModal(machine, api, reload) {
  const modal = openModal({
    title: machine ? 'Edit dialysis machine' : 'Register dialysis machine',
    subtitle: 'Machine records drive generated capacity and staff assignment.',
    content: `<form id="admin-machine-form" novalidate><div class="form-grid">
      ${inputField({ name: 'machine_code', label: 'Machine code', value: machine?.machine_code || '', required: true })}
      ${inputField({ name: 'machine_name', label: 'Machine name', value: machine?.machine_name || '', required: true })}
      ${selectField({ name: 'machine_status', label: 'Machine status', options: ['Available', 'Occupied', 'Maintenance', 'Offline', 'Unavailable'], value: machine?.machine_status || 'Available', required: true })}
      ${inputField({ name: 'daily_capacity', label: 'Daily capacity', type: 'number', min: '1', value: machine?.daily_capacity ?? 3, required: false })}
      ${textareaField({ name: 'description', label: 'Description', value: machine?.description || '', required: false, rows: 3, className: 'span-2' })}
      ${textareaField({ name: 'maintenance_remarks', label: 'Maintenance remarks', value: machine?.maintenance_remarks || '', required: false, rows: 3, className: 'span-2' })}
      ${checkboxField({ name: 'is_active', label: 'Active machine', checked: machine ? Boolean(machine.is_active) : true })}
    </div></form>`,
    actions: [
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: 'Save machine', class: 'btn-primary', close: false,
        onClick: async (apiModal) => {
          const form = $('#admin-machine-form', apiModal.body);
          if (!validateForm(form)) return false;
          const data = formData(form);
          try {
            await rpc('upsert_machine', {
              p_machine_id: machine?.machine_id || null,
              p_machine_code: String(data.machine_code || '').trim(),
              p_machine_name: String(data.machine_name || '').trim(),
              p_machine_status: data.machine_status,
              p_description: String(data.description || '').trim() || null,
              p_maintenance_remarks: String(data.maintenance_remarks || '').trim() || null,
              p_daily_capacity: data.daily_capacity === '' ? null : Number(data.daily_capacity),
              p_is_active: Boolean(data.is_active)
            });
            toast('Machine saved.', 'success');
            apiModal.close();
            await reload();
          } catch (error) { setFormMessage(form, error.message, 'error'); }
          return false;
        }
      }
    ]
  });
  return modal;
}

async function renderMachineScheduleConfiguration(container, api) {
  showLoading(container, 'Loading machine and schedule configuration…');
  const client = await getSupabase();
  let config = await rpc('get_system_config');
  let machines = await selectOrThrow(client.from('dialysis_machines').select('*').order('machine_code'));
  const state = { availability: null, start: manilaTodayISO(), end: addDays(manilaTodayISO(), 6) };

  function render() {
    const slots = configTimeSlots(config);
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Administrator', title: 'Machine and Schedule Configuration', subtitle: 'Machines, generated slots and live schedule availability.', actions: `<button type="button" class="btn btn-primary" data-add-machine>Register machine</button>` })}
      <div class="panel-stack">
        <section class="card"><div class="card-header"><div><h2>Current schedule configuration</h2><p>Operating days, hours and time slots are managed in System Configuration.</p></div><button type="button" class="btn btn-secondary btn-small" data-nav="system-configuration">Open System Configuration</button></div>
          ${renderKeyValue([
            ['Operating days', (config.operating_days || []).map((d) => WEEKDAY_NAMES[d]).join(', ')],
            ['Operating hours', `${config.operating_hours?.open || '08:00'} – ${config.operating_hours?.close || '17:00'}`],
            ['Time slots', slots.map((s) => `${s.id}: ${s.display || s.label}`).join(' · ')],
            ['Patients per machine per day', config.patients_per_machine_per_day],
            ['Version', config.version || 1]
          ])}
        </section>
        <section class="card"><div class="card-header"><div><h2>Generate capacity</h2><p>Creates MACHINE_SLOTS rows for active machines on configured operating days.</p></div></div>
          <form id="capacity-form" novalidate><div class="form-grid">
            ${inputField({ name: 'start_date', label: 'Start date', type: 'date', value: state.start, required: true })}
            ${inputField({ name: 'end_date', label: 'End date', type: 'date', value: state.end, required: true })}
          </div><div class="form-actions"><button type="button" class="btn btn-primary" data-generate-capacity>Generate capacity</button></div></form>
        </section>
        <section class="card"><div class="card-header"><div><h2>Machines</h2><p>Actual machine records drive capacity; no machine count is hardcoded.</p></div></div>
          ${renderTable({
            columns: [
              { label: 'Machine', render: (m) => `<strong>${esc(m.machine_code)}</strong><small class="field-hint">${esc(m.machine_name)}</small>` },
              { label: 'Status', render: (m) => `${badge(m.machine_status)} ${m.is_active ? badge('Active', 'success') : badge('Inactive', 'neutral')}` },
              { label: 'Daily capacity', render: (m) => esc(m.daily_capacity) },
              { label: 'Maintenance remarks', render: (m) => esc(m.maintenance_remarks || '—') },
              { label: 'Actions', className: 'actions', render: (m) => `<button type="button" class="btn btn-secondary btn-small" data-edit-machine="${esc(m.machine_id)}">Edit</button>` }
            ],
            rows: machines,
            emptyTitle: 'No machines registered',
            emptyMessage: 'Register the first dialysis machine.'
          })}
        </section>
        <section class="card"><div class="card-header"><div><h2>Machine availability</h2><p>Live availability from get_machine_availability for the selected range.</p></div></div>
          <form id="availability-form" novalidate><div class="form-grid">
            ${inputField({ name: 'start_date', label: 'Start date', type: 'date', value: state.start, required: true })}
            ${inputField({ name: 'end_date', label: 'End date', type: 'date', value: state.end, required: true })}
          </div><div class="form-actions"><button type="button" class="btn btn-secondary" data-load-availability>Load availability</button></div></form>
          <div id="availability-result" style="margin-top:1rem">${state.availability ? renderTable({
            columns: [
              { label: 'Machine', render: (r) => esc(r.machine_code || r.machine_name || '—') },
              { label: 'Date', render: (r) => esc(formatDate(r.date || r.schedule_date, true)) },
              { label: 'Slot', render: (r) => esc(r.slot_id || r.slot_key || '—') },
              { label: 'Available', render: (r) => esc(r.available ?? r.available_slots ?? '—') },
              { label: 'Total', render: (r) => esc(r.total ?? r.total_slots ?? '—') }
            ],
            rows: state.availability.machines || state.availability.rows || [],
            emptyTitle: 'No availability rows returned',
            emptyMessage: 'Generate capacity for the selected range first.'
          }) : '<div class="empty-inline">Load availability after generating capacity.</div>'}</div>
        </section>
      </div>`;
    $('[data-nav="system-configuration"]', container)?.addEventListener('click', () => api.navigate('system-configuration'));
    $('[data-add-machine]', container)?.addEventListener('click', async () => {
      await openAdminMachineModal(null, api, async () => { machines = await selectOrThrow(client.from('dialysis_machines').select('*').order('machine_code')); render(); });
    });
    $$('[data-edit-machine]', container).forEach((button) => button.addEventListener('click', async () => {
      const machine = machines.find((m) => m.machine_id === button.dataset.editMachine);
      if (machine) await openAdminMachineModal(machine, api, async () => { machines = await selectOrThrow(client.from('dialysis_machines').select('*').order('machine_code')); render(); });
    }));
    $('[data-generate-capacity]', container)?.addEventListener('click', async (event) => {
      const form = $('#capacity-form', container);
      if (!validateForm(form)) return;
      const data = formData(form);
      state.start = data.start_date; state.end = data.end_date;
      await withButton(event.currentTarget, async () => {
        const created = await rpc('ensure_capacity_slots', { p_start_date: data.start_date, p_end_date: data.end_date });
        toast(`Capacity generation complete (${created} new slot rows).`, 'success');
      }, { label: 'Generating…' });
    });
    $('[data-load-availability]', container)?.addEventListener('click', async (event) => {
      const form = $('#availability-form', container);
      if (!validateForm(form)) return;
      const data = formData(form);
      state.start = data.start_date; state.end = data.end_date;
      await withButton(event.currentTarget, async () => {
        state.availability = await rpc('get_machine_availability', { p_start_date: data.start_date, p_end_date: data.end_date });
        render();
      }, { label: 'Loading…' });
    });
  }
  render();
}

const ANALYTICS_KEYS = ['trends', 'demographics', 'attendance', 'machines', 'demand'];
const ANALYTICS_CODES = { trends: '4.1', demographics: '4.2', attendance: '4.3', machines: '4.4', demand: '4.5' };
const ANALYTICS_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  .map((label, index) => ({ value: String(index + 1), label }));
const ANALYTICS_AGE_GROUPS = [
  { value: '0-17', label: '0–17 years' }, { value: '18-39', label: '18–39 years' },
  { value: '40-59', label: '40–59 years' }, { value: '60+', label: '60 years and over' },
  { value: 'Not recorded', label: 'Not recorded' }
];
const ANALYTICS_SEXES = ['Male', 'Female', 'Prefer not to say', 'Other', 'Not recorded'].map((v) => ({ value: v, label: v }));
const ANALYTICS_MUNICIPALITIES = [
  'Agoncillo', 'Alitagtag', 'Balayan', 'Balete', 'Batangas City', 'Bauan', 'Calaca', 'Calatagan', 'Cuenca', 'Ibaan',
  'Laurel', 'Lemery', 'Lian', 'Lipa City', 'Lobo', 'Mabini', 'Malvar', 'Mataasnakahoy', 'Nasugbu', 'Padre Garcia',
  'Rosario', 'San Jose', 'San Juan', 'San Luis', 'San Nicolas', 'San Pascual', 'Santa Teresita', 'Santo Tomas',
  'Taal', 'Talisay', 'Tanauan City', 'Taysan', 'Tingloy', 'Tuy', 'Outside Batangas', 'Not recorded'
].map((v) => ({ value: v, label: v }));
const ANALYTICS_OUTCOMES = [
  { value: 'Completed', label: 'Completed (dialysis session done)' }, { value: 'Cancelled', label: 'Cancelled' },
  { value: 'Missed', label: 'Missed (no-show)' }
];
const ANALYTICS_MACHINE_STATUSES = [
  { value: 'Available', label: 'Available' }, { value: 'Occupied', label: 'Occupied' },
  { value: 'Unavailable', label: 'Unavailable (maintenance or offline)' }
];
const ANALYTICS_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((v) => ({ value: v, label: v }));

function cleanAnalyticsFilters(data = {}) {
  return Object.fromEntries(Object.entries(data)
    .filter(([, value]) => typeof value === 'string' && value.trim() !== '')
    .map(([key, value]) => [key, value.trim()]));
}

function hasAnalyticsFilters(filters = {}) {
  return Object.keys(cleanAnalyticsFilters(filters)).length > 0;
}

function analyticsYearOptions() {
  const current = Number(manilaTodayISO().slice(0, 4));
  return [0, 1, 2, 3, 4].map((offset) => ({ value: String(current + 1 - offset), label: String(current + 1 - offset) }));
}

function analyticsFilterTypes(key, extras = {}) {
  const dates = { id: 'dates', label: 'Date range', control: 'dates', keys: ['date_from', 'date_to'] };
  const month = { id: 'month', label: 'Month', control: 'select', keys: ['month'], options: ANALYTICS_MONTHS };
  const year = { id: 'year', label: 'Year', control: 'select', keys: ['year'], options: analyticsYearOptions() };
  const pick = (id, label, options) => ({ id, label, control: 'select', keys: [id], options });
  const machineOptions = (extras.machines || []).map((m) => ({
    value: m.machine_id,
    label: `${m.machine_code} · ${m.machine_name}${m.machine_status !== 'Available' && m.machine_status !== 'Occupied' ? ` (${m.machine_status})` : ''}`
  }));
  const slotOptions = (extras.slots || []).map((t) => ({ value: t.id, label: t.display || t.label || t.id }));
  switch (key) {
    case 'trends': return [dates, month, year];
    case 'demographics': return [pick('age_group', 'Age group', ANALYTICS_AGE_GROUPS), pick('sex', 'Sex', ANALYTICS_SEXES), pick('municipality', 'Municipality', ANALYTICS_MUNICIPALITIES)];
    case 'attendance': return [dates, pick('status', 'Outcome', ANALYTICS_OUTCOMES), month, year];
    case 'machines': return [pick('machine_id', 'Machine', machineOptions), pick('machine_status', 'Machine status', ANALYTICS_MACHINE_STATUSES), dates, month, year];
    default: return [pick('weekday', 'Day of the week', ANALYTICS_WEEKDAYS), pick('time_slot', 'Time slot', slotOptions), dates, month, year];
  }
}

function analyticsFilterText(type, draft) {
  if (type.control === 'dates') return `${draft.date_from || 'period start'} to ${draft.date_to || 'period end'}`;
  const value = draft[type.keys[0]];
  return type.options.find((o) => o.value === value)?.label || value;
}

function analyticsValueControl(key, type) {
  if (!type) return '';
  if (type.control === 'dates') {
    return inputField({ name: 'value_from', id: `f-${key}-value_from`, label: 'From date', type: 'date', value: '' })
      + inputField({ name: 'value_to', id: `f-${key}-value_to`, label: 'To date', type: 'date', value: '' });
  }
  return selectField({ name: 'value', id: `f-${key}-value`, label: type.label, options: type.options, value: '', placeholder: `Choose ${type.label.toLowerCase()}` });
}

function analyticsFilterBar(key, types, draft, applied) {
  const active = hasAnalyticsFilters(applied);
  const chips = types
    .filter((t) => t.keys.some((k) => draft[k]))
    .map((t) => `<span class="chip">${esc(t.label)}: ${esc(analyticsFilterText(t, draft))}<button type="button" class="analytics-chip-remove" data-remove-filter="${key}" data-filter-id="${t.id}" aria-label="Remove ${esc(t.label)} filter" style="margin-left:.35rem;border:0;background:none;cursor:pointer;font-weight:700">×</button></span>`)
    .join('');
  return `<form class="analytics-filters" data-filter-form="${key}" novalidate>
    <div class="filter-bar">
      ${selectField({ name: 'filter_type', id: `f-${key}-filter_type`, label: 'Filter', options: types.map((t) => ({ value: t.id, label: t.label })), value: '', placeholder: 'Choose a filter' })}
      <div class="analytics-filter-value" data-filter-value="${key}" style="display:contents"></div>
      <button type="button" class="btn btn-small btn-secondary" data-add-filter="${key}">Add filter</button>
    </div>
    <div class="analytics-chips" style="display:flex;flex-wrap:wrap;gap:.4rem;margin:.6rem 0">${chips || '<span class="field-hint">No filters. This category uses the measurement period.</span>'}</div>
    <div class="form-actions">
      <span class="field-hint" style="margin-right:auto">${active ? 'Filters active for this category only.' : 'Add one or more filters, then press Apply filters. Filters affect this category only.'}</span>
      <button type="button" class="btn btn-small btn-secondary" data-reset-filter="${key}">Reset filters</button>
      <button type="button" class="btn btn-small btn-primary" data-apply-filter="${key}">Apply filters</button>
    </div>
  </form>`;
}

function analyticsTrendsFilters(d, filters) {
  return analyticsFilterBar('trends', analyticsFilterTypes('trends'), d, filters);
}

function analyticsDemographicsFilters(d, filters) {
  return analyticsFilterBar('demographics', analyticsFilterTypes('demographics'), d, filters);
}

function analyticsAttendanceFilters(d, filters) {
  return analyticsFilterBar('attendance', analyticsFilterTypes('attendance'), d, filters);
}

function analyticsMachinesFilters(d, filters, machines) {
  return analyticsFilterBar('machines', analyticsFilterTypes('machines', { machines }), d, filters);
}

function analyticsDemandFilters(d, filters, slots) {
  return analyticsFilterBar('demand', analyticsFilterTypes('demand', { slots }), d, filters);
}

const ANALYTICS_CATEGORY_META = {
  trends: { title: 'Monthly Appointment Trends and Completed Dialysis Sessions', description: 'Appointment volume and completed dialysis sessions over time.' },
  demographics: { title: 'Patient Demographics', description: 'Registered patients by age group, sex, and municipality.' },
  attendance: { title: 'Patient Attendance, Cancellations, and Missed Appointments', description: 'Recorded attendance outcomes and rates. Scheduled means no outcome is recorded yet.' },
  machines: { title: 'Dialysis Machine Utilization and Availability', description: 'Machine occupancy, machine status, and available capacity.' },
  demand: { title: 'Recurring Treatment Schedules and Appointment Demand', description: 'Requests and recurring schedules by weekday and time slot.' }
};
const ANALYTICS_CATEGORY_OPTIONS = ANALYTICS_KEYS.map((k) => ({ value: k, label: `${ANALYTICS_CODES[k]} – ${ANALYTICS_CATEGORY_META[k].title}` }));
const ANALYTICS_PIE_COLORS = ['#0a4fa0', '#d62828', '#16875a', '#b7791f'];

function pctText(v) {
  return v === null || v === undefined ? '—' : `${v}%`;
}

function groupTotals(rows, keyField, valueField) {
  const totals = new Map();
  for (const r of rows || []) totals.set(r[keyField], (totals.get(r[keyField]) || 0) + Number(r[valueField] || 0));
  return [...totals.entries()].map(([label, value]) => ({ label, value }));
}

function countBy(rows, field) {
  return groupTotals((rows || []).map((r) => ({ ...r, _one: 1 })), field, '_one');
}

function analyticsRecommendationsCard(key, recs) {
  const list = recs || [];
  return `<section class="card"><div class="card-header"><div><h2>Recommendations</h2><p>Rule-based, from ${esc(ANALYTICS_CODES[key])} records in the selected filters only.</p></div></div>
      ${list.length ? `<ul class="insight-list">${list.map((r) => `<li><span class="badge ${r.severity === 'warning' ? 'badge-warning' : 'badge-neutral'}">${esc(r.severity === 'warning' ? 'Action' : 'Note')}</span> <strong>${esc(r.area)}:</strong> ${esc(r.message)}</li>`).join('')}</ul>` : '<p class="field-hint">No recommendations for the current filters.</p>'}
    </section>`;
}

async function renderAnalytics(container, api) {
  showLoading(container, 'Loading analytics workspace…');
  const state = {
    start: addDays(manilaTodayISO(), -149), end: manilaTodayISO(), granularity: 'monthly',
    monthly: [], weekly: null, overviewErrors: [], overviewData: {}, detailsOpen: false,
    bundle: null, data: {}, errors: {}, category: 'trends',
    applied: { trends: {}, demographics: {}, attendance: {}, machines: {}, demand: {} },
    draft: {}
  };

  function categoryCall(key) {
    const filters = state.applied[key] || {};
    switch (key) {
      case 'trends': return ['get_analytics_trends', { p_start_date: state.start, p_end_date: state.end, p_granularity: state.granularity, p_filters: filters }];
      case 'demographics': return ['get_analytics_demographics', { p_end_date: state.end, p_filters: filters }];
      case 'attendance': return ['get_analytics_attendance', { p_start_date: state.start, p_end_date: state.end, p_filters: filters }];
      case 'machines': return ['get_analytics_machines', { p_start_date: state.start, p_end_date: state.end, p_filters: filters }];
      default: return ['get_analytics_demand', { p_start_date: state.start, p_end_date: state.end, p_filters: filters }];
    }
  }

  async function fetchCategory(key) {
    const [name, args] = categoryCall(key);
    try {
      state.data[key] = await rpc(name, args);
      state.errors[key] = null;
    } catch (error) {
      state.data[key] = null;
      state.errors[key] = error.message;
    }
  }

  async function loadAll() {
    state.bundle = await rpc('get_analytics_bundle', { p_start_date: state.start, p_end_date: state.end, p_granularity: state.granularity });
    await Promise.all(ANALYTICS_KEYS.map(fetchCategory));
    state.overviewData = { ...state.data };
    state.overviewErrors = [];
    const segments = monthRanges(state.start, state.end);
    const monthly = await Promise.all(segments.map(async (segment) => {
      const args = { p_start_date: segment.start, p_end_date: segment.end, p_filters: {} };
      const [trend, attendance] = await Promise.allSettled([
        rpc('get_analytics_trends', { ...args, p_granularity: 'monthly' }),
        rpc('get_analytics_attendance', args)
      ]);
      if (trend.status === 'rejected' || attendance.status === 'rejected') state.overviewErrors.push(segment.label);
      return { ...segment, total: trend.status === 'fulfilled' ? trend.value.kpis?.appointments_total : null,
        completed: trend.status === 'fulfilled' ? trend.value.kpis?.completed_sessions : null,
        counts: attendance.status === 'fulfilled' ? attendance.value.counts : null };
    }));
    state.monthly = monthly;
    try { state.weekly = await rpc('get_analytics_trends', { p_start_date: state.start, p_end_date: state.end, p_granularity: 'weekly', p_filters: {} }); }
    catch { state.weekly = null; state.overviewErrors.push('weekly trends'); }
  }

  // Reads the unapplied values of every form before the page is redrawn, so a pending edit in one category survives an action in another.
  const typesFor = (key) => analyticsFilterTypes(key, { machines: state.data.machines?.machines, slots: state.data.demand?.time_slots });

  function addFilter(key) {
    captureDrafts();
    const form = $(`[data-filter-form="${key}"]`, container);
    const type = typesFor(key).find((t) => t.id === form?.querySelector('[name="filter_type"]')?.value);
    if (!type) { toast('Choose a filter first.', 'error'); return; }
    const next = { ...(state.draft[key] || {}) };
    if (type.control === 'dates') {
      const from = form.querySelector('[name="value_from"]')?.value || '';
      const to = form.querySelector('[name="value_to"]')?.value || '';
      if (!from && !to) { toast('Enter a From date, a To date, or both.', 'error'); return; }
      delete next.date_from; delete next.date_to;
      if (from) next.date_from = from;
      if (to) next.date_to = to;
    } else {
      const value = form.querySelector('[name="value"]')?.value || '';
      if (!value) { toast(`Choose a ${type.label.toLowerCase()} first.`, 'error'); return; }
      next[type.keys[0]] = value;
    }
    const clean = cleanAnalyticsFilters(next);
    if (!clean.month && !clean.year && clean.date_from && clean.date_to && clean.date_to < clean.date_from) {
      toast('The "To date" must be on or after the "From date".', 'error');
      return;
    }
    state.draft[key] = clean;
    render();
  }

  function removeFilter(key, filterId) {
    captureDrafts();
    const type = typesFor(key).find((t) => t.id === filterId);
    const next = { ...(state.draft[key] || {}) };
    (type?.keys || []).forEach((k) => delete next[k]);
    state.draft[key] = next;
    render();
  }

  function captureDrafts() {
    // Category filter drafts are kept in state.draft; nothing else to capture.
  }

  function draftOf(key) {
    return state.draft[key] || state.applied[key] || {};
  }

  async function applyCategory(key, button) {
    captureDrafts();
    const filters = cleanAnalyticsFilters(state.draft[key] || {});
    const monthOrYear = Boolean(filters.month || filters.year);
    if (!monthOrYear && filters.date_from && filters.date_to && filters.date_to < filters.date_from) {
      toast('The "To date" must be on or after the "From date".', 'error');
      return;
    }
    state.draft[key] = filters;
    state.applied[key] = { ...filters };
    await withButton(button, async () => {
      await fetchCategory(key);
      if (state.errors[key]) toast(state.errors[key], 'error');
      render();
    }, { label: 'Applying…' });
  }

  async function resetCategory(key, button) {
    captureDrafts();
    state.draft[key] = {};
    state.applied[key] = {};
    await withButton(button, async () => {
      await fetchCategory(key);
      render();
    }, { label: 'Resetting…' });
  }

  function categoryKpiNote(key, text) {
    return hasAnalyticsFilters(state.applied[key]) ? `${text} · filtered (${ANALYTICS_CODES[key]})` : text;
  }

  function categoryBody(key) {
    const T = state.data.trends, D = state.data.demographics, A = state.data.attendance, M = state.data.machines, N = state.data.demand;
    const unavailable = (k) => `<p class="field-hint">Unavailable for this selection${state.errors[k] ? `: ${esc(state.errors[k])}` : ''}.</p>`;
    if (key === 'trends') {
      const rows = T?.trend || [];
      return `<div class="panel-grid four">
          ${renderStatCard({ label: 'Appointments in range', value: T ? T.kpis.appointments_total ?? 0 : '—', note: T ? categoryKpiNote(key, 'Operational requests') : 'Unavailable' })}
          ${renderStatCard({ label: 'Confirmed', value: T ? T.kpis.confirmed ?? 0 : '—', note: 'Confirmed requests', tone: 'green' })}
          ${renderStatCard({ label: 'Pending', value: T ? T.kpis.pending ?? 0 : '—', note: 'Awaiting review', tone: 'amber' })}
          ${renderStatCard({ label: 'Completed sessions', value: T ? T.kpis.completed_sessions ?? 0 : '—', note: T ? categoryKpiNote(key, 'Dialysis sessions') : 'Unavailable', tone: 'green' })}
        </div>
        <div class="chart-grid">
          ${chartCard({ title: 'Appointment trend', subtitle: `${state.bundle.period.granularity} trend`, body: `${analyticsTrendsFilters(draftOf(key), state.applied[key])}${T ? lineChart({ labels: rows.map((r) => r.period), series: [{ name: 'Total', values: rows.map((r) => r.total), color: '#0a4fa0' }, { name: 'Confirmed', values: rows.map((r) => r.confirmed), color: '#16875a' }, { name: 'Pending', values: rows.map((r) => r.pending), color: '#b7791f' }] }) : unavailable(key)}` })}
          ${chartCard({ title: 'Trend table', subtitle: 'Appointments by period', body: T ? renderTable({ columns: [{ label: 'Period', render: (r) => esc(r.period) }, { label: 'Total', render: (r) => esc(r.total) }, { label: 'Confirmed', render: (r) => esc(r.confirmed) }, { label: 'Pending', render: (r) => esc(r.pending) }], rows, emptyTitle: 'No appointments in range', emptyMessage: 'Requests in the selected range appear here.' }) : unavailable(key), className: 'span-2' })}
        </div>
        ${analyticsRecommendationsCard(key, T?.recommendations)}`;
    }
    if (key === 'demographics') {
      const demo = D || {};
      const ageRows = demo.age_sex || [];
      return `<div class="panel-grid four">
          ${renderStatCard({ label: 'Patients matching', value: D ? demo.total ?? 0 : '—', note: D ? categoryKpiNote(key, 'Registered on or before the end date') : 'Unavailable' })}
          ${renderStatCard({ label: 'Municipality to confirm', value: D ? demo.to_confirm ?? 0 : '—', note: 'Matched from address text', tone: 'amber' })}
          ${renderStatCard({ label: 'Municipality not recorded', value: D ? demo.not_recorded ?? 0 : '—', note: 'Must be completed before booking', tone: 'amber' })}
          ${renderStatCard({ label: 'Age groups with patients', value: D ? groupTotals(ageRows, 'age_group', 'patients').length : '—', note: 'Recorded age groups' })}
        </div>
        <div class="chart-grid">
          ${chartCard({ title: 'Patients by age group', subtitle: 'Registered patients', body: `${analyticsDemographicsFilters(draftOf(key), state.applied[key])}${D ? horizontalBars({ items: groupTotals(ageRows, 'age_group', 'patients').map((r) => ({ label: r.label, value: r.value })) }) : unavailable(key)}` })}
          ${chartCard({ title: 'Patients by sex', subtitle: 'Recorded sex', body: D ? donutChart({ items: groupTotals(ageRows, 'sex', 'patients').map((r, index) => ({ label: r.label, value: r.value, color: ANALYTICS_PIE_COLORS[index % 4] })) }) : unavailable(key) })}
          ${chartCard({ title: 'Patients by municipality', subtitle: 'Registered patients', body: D ? horizontalBars({ items: (demo.municipality || []).map((r) => ({ label: r.municipality, value: r.patients })) }) : unavailable(key), className: 'span-2' })}
          ${chartCard({ title: 'Municipality table', subtitle: 'Patients and values to confirm', body: D ? renderTable({ columns: [{ label: 'Municipality', render: (r) => esc(r.municipality) }, { label: 'Patients', render: (r) => esc(r.patients) }, { label: 'To confirm', render: (r) => esc(r.to_confirm) }], rows: demo.municipality || [], emptyTitle: 'No municipality data', emptyMessage: 'Municipality is recorded on the patient profile.' }) : unavailable(key), className: 'span-2' })}
        </div>
        ${analyticsRecommendationsCard(key, demo.recommendations)}`;
    }
    if (key === 'attendance') {
      const att = A?.counts || {};
      const rates = A?.rates || {};
      const statusItems = Object.entries(A?.status_counts || {}).map(([label, value], index) => ({ label, value, color: ANALYTICS_PIE_COLORS[index % 4] }));
      return `<div class="panel-grid four">
          ${renderStatCard({ label: 'Attended', value: A ? att.attended ?? 0 : '—', note: 'Completed dialysis session', tone: 'green' })}
          ${renderStatCard({ label: 'Missed', value: A ? att.missed ?? 0 : '—', note: 'No-Show outcome', tone: 'amber' })}
          ${renderStatCard({ label: 'Cancelled', value: A ? att.cancelled ?? 0 : '—', note: 'Cancelled outcome' })}
          ${renderStatCard({ label: 'Attendance rate', value: A ? pctText(rates.attendance_rate) : '—', note: 'Attended / (Attended + Missed)', tone: 'green' })}
        </div>
        <div class="chart-grid">
          ${chartCard({ title: 'Appointment status distribution', subtitle: 'Statuses in the selected range', body: `${analyticsAttendanceFilters(draftOf(key), state.applied[key])}${A ? donutChart({ items: statusItems }) : unavailable(key)}` })}
          ${chartCard({ title: 'Outcome counts', subtitle: 'Recorded outcomes', body: A ? horizontalBars({ items: [{ label: 'Attended', value: att.attended ?? 0 }, { label: 'Missed', value: att.missed ?? 0 }, { label: 'Cancelled', value: att.cancelled ?? 0 }, { label: 'Scheduled, not yet recorded', value: att.scheduled_not_recorded ?? 0 }] }) : unavailable(key) })}
          ${chartCard({ title: 'Rates', subtitle: 'Recorded outcomes only', body: A ? renderKeyValue([
            ['Attendance rate', pctText(rates.attendance_rate), 'Attended / (Attended + Missed)'],
            ['Missed rate', pctText(rates.missed_rate), 'Missed / (Attended + Missed)'],
            ['Cancellation rate', pctText(rates.cancellation_rate), 'Cancelled / (Attended + Missed + Cancelled)']
          ]) : unavailable(key), className: 'span-2' })}
        </div>
        ${analyticsRecommendationsCard(key, A?.recommendations)}`;
    }
    if (key === 'machines') {
      const byMachine = M?.by_machine || [];
      return `<div class="panel-grid four">
          ${renderStatCard({ label: 'Machine utilization', value: M ? `${M.kpis.rate ?? 0}%` : '—', note: M ? categoryKpiNote(key, 'Occupied ÷ available slots') : 'Unavailable' })}
          ${renderStatCard({ label: 'Occupied slots', value: M ? M.kpis.occupied_slots ?? 0 : '—', note: 'Reserved, booked, or completed', tone: 'amber' })}
          ${renderStatCard({ label: 'Available slots', value: M ? M.kpis.total_available_slots ?? 0 : '—', note: 'Excludes maintenance', tone: 'green' })}
          ${renderStatCard({ label: 'Machines in scope', value: M ? M.kpis.machines_in_scope ?? 0 : '—', note: 'Matches the machine filters' })}
        </div>
        <div class="chart-grid">
          ${chartCard({ title: 'Machine utilization by machine', subtitle: 'Occupied machine slots', body: `${analyticsMachinesFilters(draftOf(key), state.applied[key], M?.machines)}${M ? barChart({ labels: byMachine.map((r) => r.machine_code), values: byMachine.map((r) => r.occupied_slots), color: '#0a4fa0' }) : unavailable(key)}` })}
          ${chartCard({ title: 'Machine status', subtitle: 'Current status of machines', body: M ? donutChart({ items: countBy(M.machines || [], 'machine_status').map((r, index) => ({ ...r, color: ANALYTICS_PIE_COLORS[index % 4] })) }) : unavailable(key) })}
          ${chartCard({ title: 'Utilization by time window', subtitle: 'Occupied and available slots', body: M ? renderTable({ columns: [{ label: 'Window start', render: (r) => esc(r.window_start) }, { label: 'Available slots', render: (r) => esc(r.available_slots) }, { label: 'Occupied slots', render: (r) => esc(r.occupied_slots) }, { label: 'Utilization', render: (r) => esc(`${r.rate}%`) }], rows: M.windows || [], emptyTitle: 'No slots in range', emptyMessage: 'Machine slots are generated for operating days.' }) : unavailable(key), className: 'span-2' })}
        </div>
        ${analyticsRecommendationsCard(key, M?.recommendations)}`;
    }
    // demand
    const rec = N?.recurring || {};
    const slots = N?.by_slot || [];
    const days = N?.by_day || [];
    const weekdays = N?.by_weekday || [];
    return `<div class="panel-grid four">
        ${renderStatCard({ label: 'Total requests', value: N ? N.total_requests ?? 0 : '—', note: N ? categoryKpiNote(key, 'Requests in range') : 'Unavailable' })}
        ${renderStatCard({ label: 'Recurring requests', value: N ? rec.recurring_requests ?? 0 : '—', note: 'Excludes cancelled requests' })}
        ${renderStatCard({ label: 'Verified schedules', value: N ? rec.verified_schedules ?? 0 : '—', note: 'Staff verified', tone: 'green' })}
        ${renderStatCard({ label: 'Awaiting verification', value: N ? rec.unverified_patient_entries ?? 0 : '—', note: 'Patient entries to verify', tone: 'amber' })}
      </div>
      <div class="chart-grid">
        ${chartCard({ title: 'Demand by time slot', subtitle: 'Requested time windows', body: `${analyticsDemandFilters(draftOf(key), state.applied[key], N?.time_slots)}${N ? horizontalBars({ items: slots.map((r) => ({ label: slotDisplay({}, r.label), value: r.requests })) }) : unavailable(key)}` })}
        ${chartCard({ title: 'Demand by weekday', subtitle: 'Requested dates', body: N ? horizontalBars({ items: days.map((r) => ({ label: r.label, value: r.requests })) }) : unavailable(key) })}
        ${chartCard({ title: 'Requests by weekday', subtitle: 'Recurring and one-off', body: N ? renderTable({ columns: [{ label: 'Weekday', render: (r) => esc(r.weekday) }, { label: 'Recurring', render: (r) => esc(r.recurring) }, { label: 'One-off', render: (r) => esc(r.one_off) }], rows: weekdays, emptyTitle: 'No requests in range', emptyMessage: 'Requests in the selected range appear here.' }) : unavailable(key), className: 'span-2' })}
      </div>
      ${analyticsRecommendationsCard(key, N?.recommendations)}`;
  }

  function overviewDashboard() {
    const A = state.overviewData.attendance, M = state.overviewData.machines, N = state.overviewData.demand;
    const total = state.bundle?.appointments?.total_in_range ?? 0;
    const completed = state.bundle?.sessions?.completed_in_range ?? 0;
    const counts = A?.counts;
    const outcomeRate = counts ? overviewRate(Number(counts.cancelled || 0) + Number(counts.missed || 0), total) : null;
    const rows = state.monthly;
    const monthlyAvailable = rows.length && rows.every((r) => r.total != null && r.completed != null && r.counts);
    const unavailable = '<p class="field-hint">Data is unavailable for this selection.</p>';
    const monthlyChart = (series) => monthlyAvailable ? lineChart({ labels: rows.map((r) => r.label), series }) : unavailable;
    const heading = (title, subtitle) => `<div class="analytics-overview-heading"><h2>${esc(title)}</h2><p>${esc(subtitle)}</p></div>`;
    const windows = M?.windows || [];
    const demandDays = N?.by_day || [], demandSlots = N?.by_slot || [];
    const occupied = Number(M?.kpis?.occupied_slots || 0), capacity = Number(M?.kpis?.total_available_slots || 0);
    const free = Math.max(0, capacity - occupied);
    const recs = [A, M, N, state.overviewData.trends].flatMap((v) => v?.recommendations || []);
    const concernCount = recs.filter((r) => r.severity === 'warning').length;
    const slotItems = windows.map((w) => ({ label: w.window_start, value: Number(w.rate || 0) }));
    const attItems = counts ? [
      { label: 'Completed', value: counts.attended, color: '#148544' },
      { label: 'Cancelled', value: counts.cancelled, color: '#df9200' },
      { label: 'Missed', value: counts.missed, color: '#b52727' },
      { label: 'No outcome recorded', value: counts.scheduled_not_recorded, color: '#9aaac0' }
    ] : [];
    return `<div id="analytics-report-content" class="analytics-overview">
      <div class="panel-grid three overview-stats">
        ${renderStatCard({ label: 'Appointments', value: total, note: 'Recorded in selected period' })}
        ${renderStatCard({ label: 'Completed sessions', value: completed, note: 'Completed dialysis sessions', tone: 'green' })}
        ${renderStatCard({ label: 'Cancelled / Missed', value: outcomeRate == null ? '—' : `${outcomeRate}%`, note: 'Of appointments in the period', tone: 'red' })}
      </div>
      ${heading('Appointment overview', 'Descriptive analytics · Time-series and comparative analysis')}
      <div class="chart-grid">
        ${chartCard({ title: 'Chart 1. Monthly appointments vs. completed dialysis sessions', subtitle: 'Appointments by scheduled date and completed sessions by treatment date.', body: monthlyChart([{ name: 'Appointments', values: rows.map((r) => r.total), color: '#0a4fa0' }, { name: 'Completed sessions', values: rows.map((r) => r.completed), color: '#7043a2' }]) })}
        ${chartCard({ title: 'Chart 2. Appointment outcome distribution', subtitle: 'Completed, cancelled, missed and appointments without a recorded outcome.', body: A ? donutChart({ items: attItems }) : unavailable })}
        ${chartCard({ title: 'Chart 3. Monthly cancelled and missed appointments', subtitle: 'Recorded outcomes by appointment date.', body: monthlyChart([{ name: 'Cancelled', values: rows.map((r) => r.counts?.cancelled), color: '#df9200' }, { name: 'Missed', values: rows.map((r) => r.counts?.missed), color: '#b52727' }]) })}
        ${chartCard({ title: 'Chart 4. Appointment completion rate by month', subtitle: 'Appointments with a completed session ÷ appointments. Months without appointments have no rate.', body: monthlyAvailable && rows.some((r) => r.total > 0) ? lineChart({ labels: rows.filter((r) => r.total > 0).map((r) => r.label), series: [{ name: 'Completion rate (%)', values: rows.filter((r) => r.total > 0).map((r) => overviewRate(r.counts.attended, r.total)), color: '#16875a' }] }) : unavailable })}
      </div>
      ${heading('Appointment demand analysis', 'Descriptive analytics · Frequency distribution analysis')}
      <div class="analytics-three-grid">
        ${chartCard({ title: 'Chart 5. Appointment demand by day of the week', subtitle: 'Requests by requested weekday.', body: N ? barChart({ labels: demandDays.map((r) => r.label), values: demandDays.map((r) => r.requests), color: '#e58c1c' }) : unavailable })}
        ${chartCard({ title: 'Chart 6. Appointment demand by time slot', subtitle: 'Requests by preferred shift.', body: N ? barChart({ labels: demandSlots.map((r) => r.label), values: demandSlots.map((r) => r.requests), color: '#e58c1c' }) : unavailable })}
        ${chartCard({ title: 'Chart 7. Weekly appointment trend', subtitle: 'Appointments by confirmed date, or requested date when unconfirmed.', body: state.weekly ? lineChart({ labels: (state.weekly.trend || []).map((r) => r.period), series: [{ name: 'Appointments', values: (state.weekly.trend || []).map((r) => r.total), color: '#0a4fa0' }] }) : unavailable })}
      </div>
      ${heading('Dialysis schedule utilization', 'Occupied and remaining generated slots on operating machines')}
      <div class="analytics-three-grid">
        ${chartCard({ title: 'Chart 8. Schedule utilization by day', subtitle: 'Occupied and remaining slots by weekday.', body: '<p class="field-hint">Weekday capacity data is not available from the current analytics service.</p>' })}
        ${chartCard({ title: 'Chart 9. Schedule utilization by time slot', subtitle: 'Occupied slots as a percentage of generated usable slots.', body: M ? barChart({ labels: slotItems.map((r) => r.label), values: slotItems.map((r) => r.value), color: '#137c88' }) : unavailable })}
        ${chartCard({ title: 'Chart 10. Overall schedule utilization', subtitle: 'Share of generated usable slots occupied.', body: M ? donutChart({ items: [{ label: 'Occupied', value: occupied, color: '#137c88' }, { label: 'Remaining', value: free, color: '#cfe3ee' }] }) : unavailable })}
      </div>
      ${heading('Supporting tables', 'Monthly operational summary and utilization summary')}
      <div class="chart-grid">
        ${chartCard({ title: 'Table 1. Monthly operational summary', body: renderTable({ columns: [{ label: 'Month', key: 'label' }, { label: 'Appointments', render: (r) => esc(r.total ?? '—') }, { label: 'Completed sessions', render: (r) => esc(r.completed ?? '—') }], rows }) })}
        ${chartCard({ title: 'Table 2. Schedule utilization summary', body: M ? renderTable({ columns: [{ label: 'Time slot', render: (r) => esc(r.window_start) }, { label: 'Occupied', render: (r) => esc(r.occupied_slots) }, { label: 'Remaining', render: (r) => esc(Math.max(0, Number(r.available_slots || 0) - Number(r.occupied_slots || 0))) }], rows: windows }) : unavailable })}
      </div>
      ${heading('Prescriptive analytics', 'Operational decision support · Review recommendations before taking action')}
      <div class="panel-grid three overview-stats">
        ${renderStatCard({ label: 'Detected concerns', value: concernCount, note: 'Warnings from available analytics', tone: 'red' })}
        ${renderStatCard({ label: 'Recommendations', value: recs.length, note: 'Generated from current rules' })}
        ${renderStatCard({ label: 'Planning actions', value: '—', note: 'Not tracked by the current system' })}
      </div>
      ${heading('Operational charts', 'Evidence for operational review')}
      <div class="analytics-three-grid">
        ${chartCard({ title: 'Chart 1. Appointment demand vs. available capacity', subtitle: 'Requests and capacity must share the same date and shift.', body: '<p class="field-hint">Comparable date-and-shift capacity data is not available from the current analytics service.</p>' })}
        ${chartCard({ title: 'Chart 2. Cancelled and missed appointment trends', subtitle: 'Recorded outcomes by appointment month.', body: monthlyChart([{ name: 'Cancelled', values: rows.map((r) => r.counts?.cancelled), color: '#df9200' }, { name: 'Missed', values: rows.map((r) => r.counts?.missed), color: '#b52727' }]) })}
        ${chartCard({ title: 'Chart 3. Schedule utilization by shift', subtitle: 'Occupied percentage of generated usable slots.', body: M ? barChart({ labels: slotItems.map((r) => r.label), values: slotItems.map((r) => r.value), color: '#137c88' }) : unavailable })}
      </div>
      <div class="chart-grid">
        ${chartCard({ title: 'Chart 4. Available slots from cancelled appointments', subtitle: 'Released and rebooked slots.', body: '<p class="field-hint">Rebooking history is not currently tracked, so this comparison is unavailable.</p>' })}
        ${chartCard({ title: 'Chart 5. Recurring high-demand periods', subtitle: 'Demand compared with capacity over time.', body: '<p class="field-hint">Comparable historical demand and capacity by period are not currently available.</p>' })}
      </div>
      ${heading('General operational recommendations', 'Rule-based insights for the selected reporting period')}
      <div class="analytics-recommendations">${recs.length ? recs.map((r, i) => `<section class="card"><div class="recommendation-title"><h3>${i + 1}. ${esc(r.area || 'Operational review')}</h3><span class="badge ${r.severity === 'warning' ? 'badge-warning' : 'badge-neutral'}">${r.severity === 'warning' ? 'Review' : 'Note'}</span></div><p>${esc(r.message)}</p></section>`).join('') : '<section class="card"><p>No rule-based recommendations for this period.</p></section>'}</div>
      ${state.overviewErrors.length ? `<p class="notice notice-warning">Some analytics could not be loaded: ${esc(state.overviewErrors.join(', '))}.</p>` : ''}
    </div>`;
  }

  function renderAnalyticsView() {
    if (!ANALYTICS_KEYS.includes(state.category)) state.category = 'trends';
    return `<section class="card"><div class="card-header"><div><h2>Analytics category</h2><p>Choose one objective category. Each category has its own filters, charts, and recommendations.</p></div></div>
        ${selectField({ name: 'category', id: 'analytics-category', label: 'Analytics category', options: ANALYTICS_CATEGORY_OPTIONS, value: state.category, required: true })}
        <div class="form-actions"><button type="button" class="btn btn-secondary" data-print-analytics>Print / PDF</button><button type="button" class="btn btn-secondary" data-csv-analytics>Download CSV</button></div>
      </section>
      ${categoryBody(state.category)}`;
  }

  function render() {
    const b = state.bundle;
    if (!b) {
      container.innerHTML = `${renderSectionHeader({ eyebrow: 'Administrator', title: 'Analytics and Reports', subtitle: 'Operational analytics only; no clinical conclusions.' })}<div class="state-card state-loading"><span class="spinner"></span><h3>Loading analytics…</h3></div>`;
      return;
    }

    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Administrator', title: 'Analytics and Reports', subtitle: 'Operational scheduling and recorded outcomes only.' })}
      <div class="panel-stack">
        <form class="card analytics-period" id="analytics-period" novalidate>
          <div><h2>Reporting period</h2><p>Choose a date range of up to 366 days. Completed sessions count actual recorded sessions.</p></div>
          ${inputField({ name: 'start', label: 'From', type: 'date', value: state.start, required: true })}
          ${inputField({ name: 'end', label: 'To', type: 'date', value: state.end, required: true })}
          <button type="submit" class="btn btn-secondary">Apply period</button>
          <button type="button" class="btn btn-primary" data-print-overview>Generate PDF report</button>
        </form>
        ${overviewDashboard()}
        <details class="analytics-details" ${state.detailsOpen ? 'open' : ''}><summary>Detailed analytics and filters</summary>${renderAnalyticsView()}</details>
      </div>`;

    $('.analytics-details', container)?.addEventListener('toggle', (event) => { state.detailsOpen = event.currentTarget.open; });
    $('#analytics-period', container)?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = formData(form);
      if (!values.start || !values.end || values.start > values.end || (Date.parse(`${values.end}T00:00:00Z`) - Date.parse(`${values.start}T00:00:00Z`)) / 86400000 > 366) {
        setFormMessage(form, 'Choose a valid date range of up to 366 days.', 'error'); return;
      }
      const old = { start: state.start, end: state.end };
      state.start = values.start; state.end = values.end;
      state.applied = { trends: {}, demographics: {}, attendance: {}, machines: {}, demand: {} }; state.draft = {};
      const button = form.querySelector('[type=submit]');
      await withButton(button, async () => {
        try { await loadAll(); render(); } catch (error) { Object.assign(state, old); setFormMessage(form, error.message || 'Unable to load analytics.', 'error'); }
      }, { label: 'Loading…' });
    });
    $('[data-print-overview]', container)?.addEventListener('click', () => {
      const report = $('#analytics-report-content', container);
      printReport({ title: 'Analytics and prescriptive report', subtitle: `${state.start} – ${state.end}`, preparedBy: api.context.displayName, content: report.innerHTML,
        customStyles: '.panel-grid,.chart-grid,.analytics-three-grid,.analytics-recommendations{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.card{border:1px solid #dce5f0;border-radius:8px;padding:12px;break-inside:avoid}.chart svg{width:100%;height:auto}.chart-legend span,.donut-legend li{display:inline-block;margin-right:10px}.chart-legend i,.donut-legend i{display:inline-block;width:9px;height:9px;margin-right:4px}.donut{width:140px}.donut-legend{list-style:none;padding:0}.analytics-overview-heading{margin-top:20px}.analytics-overview-heading p{margin:0}.chart-label{font-size:11px}.badge{font-size:10px}.state-empty{padding:10px}' });
    });
    $('[data-print-analytics]', container)?.addEventListener('click', () => printAnalyticsReport(b, { preparedBy: api.context.displayName }));
    $('[data-csv-analytics]', container)?.addEventListener('click', () => downloadAnalyticsCSV(b));
    $('#analytics-category', container)?.addEventListener('change', (event) => { if (!event.target.value) return; captureDrafts(); state.category = event.target.value; render(); });
    ANALYTICS_KEYS.forEach((key) => {
      $(`[data-filter-form="${key}"]`, container)?.addEventListener('submit', (event) => event.preventDefault());
      $(`#f-${key}-filter_type`, container)?.addEventListener('change', (event) => {
        const slot = $(`[data-filter-value="${key}"]`, container);
        if (slot) slot.innerHTML = analyticsValueControl(key, typesFor(key).find((t) => t.id === event.target.value));
      });
      $(`[data-add-filter="${key}"]`, container)?.addEventListener('click', () => addFilter(key));
      container.querySelectorAll(`[data-remove-filter="${key}"]`).forEach((btn) => btn.addEventListener('click', () => removeFilter(key, btn.dataset.filterId)));
      $(`[data-apply-filter="${key}"]`, container)?.addEventListener('click', (event) => applyCategory(key, event.currentTarget));
      $(`[data-reset-filter="${key}"]`, container)?.addEventListener('click', (event) => resetCategory(key, event.currentTarget));
    });
  }

  await loadAll();
  render();
}

async function renderAuditLogs(container, api) {
  showLoading(container, 'Loading audit logs…');
  const client = await getSupabase();
  let rows = await selectOrThrow(client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(500));
  const state = { search: '', module: '', severity: '', start: '', end: '' };
  function modules() { return [...new Set(rows.map((r) => r.affected_module).filter(Boolean))].sort(); }
  function filtered() {
    const needle = state.search.trim().toLowerCase();
    return rows.filter((r) => {
      if (state.module && r.affected_module !== state.module) return false;
      if (state.severity && r.severity !== state.severity) return false;
      if (state.start && String(r.created_at).slice(0, 10) < state.start) return false;
      if (state.end && String(r.created_at).slice(0, 10) > state.end) return false;
      if (!needle) return true;
      return `${r.activity} ${r.affected_module} ${r.affected_record_id || ''} ${r.actor_name || ''} ${r.actor_email || ''} ${r.actor_role || ''} ${JSON.stringify(r.details || {})}`.toLowerCase().includes(needle);
    });
  }
  function render() {
    const visible = filtered();
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Administrator', title: 'Audit Logs', subtitle: 'Protected, filterable record of system activity. Ordinary users cannot edit it.', actions: `<button type="button" class="btn btn-secondary" data-print-audit>Print / PDF</button><button type="button" class="btn btn-secondary" data-csv-audit>Download CSV</button>` })}
      <div class="panel-stack">
        <section class="card">
          <div class="toolbar">
            <div class="form-field"><label for="audit-search">Search</label><input id="audit-search" type="search" value="${esc(state.search)}" placeholder="Activity, actor, record or details" /></div>
            <div class="form-field"><label for="audit-module">Module</label><select id="audit-module"><option value="">All modules</option>${modules().map((m) => `<option value="${esc(m)}" ${state.module === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
            <div class="form-field"><label for="audit-severity">Severity</label><select id="audit-severity"><option value="">All severities</option>${['Info', 'Warning', 'Error'].map((s) => `<option value="${s}" ${state.severity === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="form-field"><label for="audit-start">Start date</label><input id="audit-start" type="date" value="${esc(state.start)}" /></div>
            <div class="form-field"><label for="audit-end">End date</label><input id="audit-end" type="date" value="${esc(state.end)}" /></div>
          </div>
          <p class="muted">Showing ${visible.length} entr${visible.length === 1 ? 'y' : 'ies'}. Audit logs are read-only.</p>
          ${renderTable({
            columns: [
              { label: 'Timestamp', render: (r) => esc(formatDateTime(r.created_at)) },
              { label: 'Activity', render: (r) => esc(r.activity) },
              { label: 'Module', render: (r) => esc(r.affected_module) },
              { label: 'Record', render: (r) => esc(r.affected_record_id || '—') },
              { label: 'Actor', render: (r) => `${esc(r.actor_name || '—')}<small class="field-hint">${esc(r.actor_email || '')} · ${esc(r.actor_role || '')}</small>` },
              { label: 'Severity', render: (r) => badge(r.severity) },
            ],
            rows: visible,
            emptyTitle: 'No audit logs match',
            emptyMessage: 'Adjust filters or reload the latest audit records.'
          })}
        </section>
      </div>`;
    $('#audit-search', container)?.addEventListener('input', (event) => { state.search = event.target.value; keepSearchFocus(container, render); });
    $('#audit-module', container)?.addEventListener('change', (event) => { state.module = event.target.value; render(); });
    $('#audit-severity', container)?.addEventListener('change', (event) => { state.severity = event.target.value; render(); });
    $('#audit-start', container)?.addEventListener('change', (event) => { state.start = event.target.value; render(); });
    $('#audit-end', container)?.addEventListener('change', (event) => { state.end = event.target.value; render(); });
    $('[data-print-audit]', container)?.addEventListener('click', () => printAuditReport(visible, { filters: state, preparedBy: api.context.displayName }));
    $('[data-csv-audit]', container)?.addEventListener('click', () => downloadAuditCSV(visible));
  }
  render();
}

async function renderAdminEmail(container, api) {
  const client = await getSupabase();
  const [patients, staff] = await Promise.all([
    selectOrThrow(client.from('patients').select('full_name,email').order('full_name')).catch(() => []),
    selectOrThrow(client.from('staff').select('full_name,email').order('full_name')).catch(() => [])
  ]);
  const seen = new Set();
  const recipients = [...patients, ...staff]
    .filter((r) => r.email && !seen.has(r.email) && seen.add(r.email))
    .map((r) => ({ name: r.full_name || r.email, email: r.email }));
  await renderEmailWorkspace(container, api, {
    eyebrow: 'Administrator',
    recipients,
    templates: staffEmailTemplates(api.context.displayName)
  });
}

async function init() {
  const context = await guardRole('super_admin');
  if (!context.staffId) throw new Error('No active Administrator record was found for this account.');
  await setupPanel({
    role: 'super_admin',
    context,
    sidebar: SIDEBAR,
    defaultSection: 'dashboard',
    chatbot: false,
    sections: {
      dashboard: { render: renderDashboard },
      'user-management': { render: renderUserManagement },
      'staff-management-and-roles': { render: renderStaffManagement },
      'system-configuration': { render: renderSystemConfiguration },
      'analytics-and-reports': { render: renderAnalytics },
      'audit-logs': { render: renderAuditLogs },
      email: { render: renderAdminEmail }
    }
  });
}

init().catch((error) => {
  const app = $('#app');
  if (app) app.innerHTML = `<div class="state-card state-error" style="margin:2rem"><span class="state-icon">!</span><h3>Unable to open Administrator Panel</h3><p>${esc(error.message)}</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Go to Log In</a></div>`;
  console.error(error);
});
