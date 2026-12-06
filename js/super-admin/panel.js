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
import { downloadAnalyticsCSV, downloadAuditCSV, printAuditReport } from '../core/reports.js';
import { monthRanges, overviewRate, recommendationContext, knownAnalyticsValues, sampleDataNotice, demandExtremes, monthlyOutcomeRecommendations } from './analytics-overview.js';
import { loadConfig } from '../core/config.js';
import { printReport } from '../core/ui.js';

const SIDEBAR = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'analytics-and-reports', label: 'Analytics and Reports', icon: '▥' },
  { id: 'staff-management-and-roles', label: 'Staff Management and Roles', icon: '♟' },
  { id: 'system-configuration', label: 'System Configuration', icon: '⚙' },
  { id: 'audit-logs', label: 'Audit Logs', icon: '▧' }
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
            emptyMessage: 'Adjust filters or add a staff account.'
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
const ANALYTICS_PIE_COLORS = ['#0a4fa0', '#d62828', '#16875a', '#b7791f'];

function groupTotals(rows, keyField, valueField) {
  const totals = new Map();
  for (const r of rows || []) totals.set(r[keyField], (totals.get(r[keyField]) || 0) + Number(r[valueField] || 0));
  return [...totals.entries()].map(([label, value]) => ({ label, value }));
}

async function renderAnalytics(container, api) {
  showLoading(container, 'Loading analytics workspace…');
  const isDemo = (await loadConfig()).demoMode;
  const state = {
    start: addDays(manilaTodayISO(), -149), end: manilaTodayISO(), granularity: 'monthly',
    monthly: [], weekly: null, overviewErrors: [], overviewData: {},
    bundle: null, data: {}, errors: {}
  };

  function categoryCall(key) {
    const filters = {};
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
      const [trend, attendance, demand, machines] = await Promise.allSettled([
        rpc('get_analytics_trends', { ...args, p_granularity: 'monthly' }),
        rpc('get_analytics_attendance', args),
        rpc('get_analytics_demand', args),
        rpc('get_analytics_machines', args)
      ]);
      if ([trend, attendance, demand, machines].some((result) => result.status === 'rejected')) state.overviewErrors.push(segment.label);
      return { ...segment, total: trend.status === 'fulfilled' ? trend.value.kpis?.appointments_total : null,
        completed: trend.status === 'fulfilled' ? trend.value.kpis?.completed_sessions : null,
        counts: attendance.status === 'fulfilled' ? attendance.value.counts : null,
        demand: demand.status === 'fulfilled' ? demand.value.total_requests : null,
        capacity: machines.status === 'fulfilled' ? machines.value.kpis?.total_available_slots : null };
    }));
    state.monthly = monthly;
    try { state.weekly = await rpc('get_analytics_trends', { p_start_date: state.start, p_end_date: state.end, p_granularity: 'weekly', p_filters: {} }); }
    catch { state.weekly = null; state.overviewErrors.push('weekly trends'); }
  }

  function demographicsBody() {
    const D = state.data.demographics;
    const unavailable = `<p class="field-hint">Patient demographics are unavailable${state.errors.demographics ? `: ${esc(state.errors.demographics)}` : ''}.</p>`;
      const demo = D || {};
      const ageRows = knownAnalyticsValues(demo.age_sex, 'age_group');
      const sexRows = knownAnalyticsValues(demo.age_sex, 'sex');
      const municipalityRows = knownAnalyticsValues(demo.municipality, 'municipality');
      return `<div class="panel-grid three">
          ${renderStatCard({ label: 'Patients matching', value: D ? demo.total ?? 0 : '—', note: D ? 'Registered on or before the end date' : 'Unavailable' })}
          ${renderStatCard({ label: 'Municipality to confirm', value: D ? demo.to_confirm ?? 0 : '—', note: 'Matched from address text', tone: 'amber' })}
          ${renderStatCard({ label: 'Age groups with patients', value: D ? groupTotals(ageRows, 'age_group', 'patients').length : '—', note: 'Recorded age groups' })}
        </div>
        <div class="chart-grid">
          ${chartCard({ title: 'Patients by age group', subtitle: 'Known ages only; missing values excluded', body: `${D ? horizontalBars({ items: groupTotals(ageRows, 'age_group', 'patients').map((r) => ({ label: r.label, value: r.value })) }) : unavailable}` })}
          ${chartCard({ title: 'Patients by sex', subtitle: 'Known values only; missing values excluded', body: D ? donutChart({ items: groupTotals(sexRows, 'sex', 'patients').map((r, index) => ({ label: r.label, value: r.value, color: ANALYTICS_PIE_COLORS[index % 4] })) }) : unavailable })}
          ${chartCard({ title: 'Patients by municipality', subtitle: 'Known values only; missing values excluded', body: D ? horizontalBars({ items: municipalityRows.map((r) => ({ label: r.municipality, value: r.patients })) }) : unavailable, className: 'span-2' })}
          ${chartCard({ title: 'Municipality table', subtitle: 'Known values only; missing values excluded', body: D ? renderTable({ columns: [{ label: 'Municipality', render: (r) => esc(r.municipality) }, { label: 'Patients', render: (r) => esc(r.patients) }, { label: 'To confirm', render: (r) => esc(r.to_confirm) }], rows: municipalityRows, emptyTitle: 'No municipality data', emptyMessage: 'Municipality is recorded on the patient profile.' }) : unavailable, className: 'span-2' })}
        </div>`;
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
    const recContext = recommendationContext(state.overviewData);
    const recs = [...[A, M, N, state.overviewData.trends].flatMap((v) => v?.recommendations || []), ...monthlyOutcomeRecommendations(rows, recContext.thresholds)];
    const concernCount = recs.filter((r) => r.severity === 'warning').length;
    const extremes = demandExtremes(rows);
    const cancelledRate = counts ? overviewRate(Number(counts.cancelled || 0), total) : null;
    const missedRate = counts ? overviewRate(Number(counts.missed || 0), total) : null;
    const evidence = recContext.attendance;
    const rateLabel = (value) => value == null ? 'Not available' : `${value}%`;
    const slotItems = windows.map((w) => ({ label: w.window_start, value: Number(w.rate || 0) }));
    const attItems = counts ? [
      { label: 'Completed', value: counts.attended, color: '#148544' },
      { label: 'Cancelled', value: counts.cancelled, color: '#df9200' },
      { label: 'Missed', value: counts.missed, color: '#b52727' }
    ] : [];
    return `<div class="analytics-overview">
      <div class="panel-grid three overview-stats">
        ${renderStatCard({ label: 'Appointments', value: total, note: 'Recorded in selected period' })}
        ${renderStatCard({ label: 'Completed sessions', value: completed, note: 'Completed dialysis sessions', tone: 'green' })}
        ${renderStatCard({ label: 'Cancelled / Missed', value: outcomeRate == null ? '—' : `${outcomeRate}%`, note: 'Of appointments in the period', tone: 'red' })}
      </div>
      <div class="panel-grid two">
        ${renderStatCard({ label: 'Cancelled appointments', value: counts ? counts.cancelled ?? 0 : '—', note: cancelledRate == null ? 'Percentage unavailable' : `${cancelledRate}% of appointments in the period` })}
        ${renderStatCard({ label: 'Missed appointments', value: counts ? counts.missed ?? 0 : '—', note: missedRate == null ? 'Percentage unavailable' : `${missedRate}% of appointments in the period`, tone: 'amber' })}
      </div>
      ${heading('Appointment overview', 'Descriptive analytics · Time-series and comparative analysis')}
      <div class="chart-grid">
        ${chartCard({ title: 'Monthly appointments vs. completed dialysis sessions', subtitle: 'Appointments by scheduled date and completed sessions by treatment date.', body: monthlyChart([{ name: 'Appointments', values: rows.map((r) => r.total), color: '#0a4fa0' }, { name: 'Completed sessions', values: rows.map((r) => r.completed), color: '#7043a2' }]) })}
        ${chartCard({ title: 'Appointment outcome distribution', subtitle: 'Completed, cancelled and missed outcomes only; other appointments are excluded.', body: A ? donutChart({ items: attItems }) : unavailable })}
        ${chartCard({ title: 'Monthly cancelled and missed appointments', subtitle: 'Recorded outcomes by appointment date.', body: monthlyChart([{ name: 'Cancelled', values: rows.map((r) => r.counts?.cancelled), color: '#df9200' }, { name: 'Missed', values: rows.map((r) => r.counts?.missed), color: '#b52727' }]) })}
        ${chartCard({ title: 'Appointment completion rate by month', subtitle: 'Appointments with a completed session ÷ appointments. Months without appointments have no rate.', body: monthlyAvailable && rows.some((r) => r.total > 0) ? lineChart({ labels: rows.filter((r) => r.total > 0).map((r) => r.label), series: [{ name: 'Completion rate (%)', values: rows.filter((r) => r.total > 0).map((r) => overviewRate(r.counts.attended, r.total)), color: '#16875a' }] }) : unavailable })}
      </div>
      ${chartCard({ title: 'Highest and lowest monthly appointment demand', subtitle: 'Full calendar months only, based on appointment dates. Partial months are excluded.', body: extremes ? `<div class="demand-extremes"><p><strong>Highest:</strong> ${esc(extremes.high.join(', '))} · ${esc(extremes.highCount)} appointments</p><p><strong>Lowest:</strong> ${esc(extremes.low.join(', '))} · ${esc(extremes.lowCount)} appointments</p><p class="chart-footnote">${esc(extremes.fullMonths)} full month(s) compared${extremes.excludedPartial ? `; ${esc(extremes.excludedPartial)} partial month(s) excluded` : ''}. Equal counts are shown as ties.</p></div>` : '<p class="field-hint">No comparison is available: at least one complete month with appointments and complete monthly data is needed.</p>' })}
      ${heading('Appointment demand analysis', 'Descriptive analytics · Frequency distribution analysis')}
      <div class="analytics-three-grid">
        ${chartCard({ title: 'Appointment demand by day of the week', subtitle: 'Requests by requested weekday.', body: N ? barChart({ labels: demandDays.map((r) => r.label), values: demandDays.map((r) => r.requests), color: '#e58c1c' }) : unavailable })}
        ${chartCard({ title: 'Appointment demand by time slot', subtitle: 'Requests by preferred shift.', body: N ? barChart({ labels: demandSlots.map((r) => r.label), values: demandSlots.map((r) => r.requests), color: '#e58c1c' }) : unavailable })}
        ${chartCard({ title: 'Weekly appointment trend', subtitle: 'Appointments by confirmed date, or requested date when unconfirmed.', body: state.weekly ? lineChart({ labels: (state.weekly.trend || []).map((r) => r.period), series: [{ name: 'Appointments', values: (state.weekly.trend || []).map((r) => r.total), color: '#0a4fa0' }] }) : unavailable })}
      </div>
      ${heading('Dialysis schedule utilization', 'Occupied and remaining generated slots on operating machines')}
      <div class="chart-grid">
        ${chartCard({ title: 'Schedule utilization by time slot', subtitle: 'Occupied slots as a percentage of generated usable slots.', body: M ? barChart({ labels: slotItems.map((r) => r.label), values: slotItems.map((r) => r.value), color: '#137c88' }) : unavailable })}
        ${chartCard({ title: 'Overall schedule utilization', subtitle: 'Share of generated usable slots occupied.', body: M ? donutChart({ items: [{ label: 'Occupied', value: occupied, color: '#137c88' }, { label: 'Remaining', value: free, color: '#cfe3ee' }] }) : unavailable })}
      </div>
      ${heading('Supporting tables', 'Monthly operational summary and utilization summary')}
      <div class="chart-grid">
        ${chartCard({ title: 'Monthly operational summary', body: renderTable({ columns: [{ label: 'Month', key: 'label' }, { label: 'Appointments', render: (r) => esc(r.total ?? '—') }, { label: 'Completed sessions', render: (r) => esc(r.completed ?? '—') }], rows }) })}
        ${chartCard({ title: 'Schedule utilization summary', body: M ? renderTable({ columns: [{ label: 'Time slot', render: (r) => esc(r.window_start) }, { label: 'Occupied', render: (r) => esc(r.occupied_slots) }, { label: 'Remaining', render: (r) => esc(Math.max(0, Number(r.available_slots || 0) - Number(r.occupied_slots || 0))) }], rows: windows }) : unavailable })}
      </div>
      ${heading('Patient demographics', 'Patients registered on or before the end of the reporting period.') }
      ${demographicsBody()}
      ${heading('Prescriptive analytics', 'Rule-based decision support only. Recommendations do not change schedules or make clinical decisions.')}
      <div class="panel-grid two overview-stats">
        ${renderStatCard({ label: 'Detected concerns', value: concernCount, note: 'Warnings from available analytics', tone: 'red' })}
        ${renderStatCard({ label: 'Recommendations', value: recs.length, note: 'Generated from current rules' })}
      </div>
      ${heading('Demand and capacity', 'Period totals for operational review')}
      <div class="chart-grid">
        ${chartCard({ title: 'Monthly demand and generated capacity', subtitle: 'Requests by requested date and usable generated slots in each month. Monthly totals do not show whether capacity matched each requested date and shift; missing generated slots do not prove zero actual capacity.', body: rows.every((r) => r.demand != null && r.capacity != null) ? lineChart({ labels: rows.map((r) => r.label), series: [{ name: 'Requests (including cancellations)', values: rows.map((r) => r.demand), color: '#df9200' }, { name: 'Generated usable slots', values: rows.map((r) => r.capacity), color: '#137c88' }] }) : unavailable })}
      </div>
      ${heading('General operational recommendations', `Rule-based insights · ${state.start} to ${state.end} · Review before acting`)}
      ${recContext.missing.length ? `<p class="notice notice-warning">Recommendations may be incomplete: ${esc(recContext.missing.join(', '))} analytics could not be loaded.</p>` : ''}
      <div class="analytics-recommendations">${recs.length ? recs.map((r) => `<section class="card recommendation-card"><div class="recommendation-title"><h3>${esc(r.area || 'Operational review')}</h3><span class="badge ${r.severity === 'warning' ? 'badge-warning' : 'badge-neutral'}">${r.severity === 'warning' ? 'Review' : 'Note'}</span></div><p>${esc(r.message)}</p></section>`).join('') : `<section class="card recommendation-empty"><div class="recommendation-empty-icon" aria-hidden="true">i</div><div><h3>${recContext.missing.length ? 'Recommendations are incomplete' : 'No recommendations triggered'}</h3><p>${recContext.missing.length ? 'Some sources are unavailable. Try reloading or changing the reporting period; an empty list does not mean there are no concerns.' : 'The available rules did not produce a recommendation for this period. This does not mean that no operational issues exist.'}</p></div></section>`}</div>
      <section class="recommendation-evidence" aria-label="Recommendation context"><h3>Attendance context</h3>${evidence ? `<p><strong>${esc(evidence.recorded)}</strong> recorded outcomes · Missed rate <strong>${esc(rateLabel(evidence.missedRate))}</strong> · Cancellation rate <strong>${esc(rateLabel(evidence.cancellationRate))}</strong>.</p><p>Missed rate uses completed and missed appointments; cancellation rate uses all three recorded outcomes. Pending appointments are excluded.</p>${recContext.thresholds ? `<p>Attendance alerts require at least ${esc(recContext.thresholds.minimum)} recorded outcomes. Review is triggered at ${esc(recContext.thresholds.missed)}% missed or ${esc(recContext.thresholds.cancellation)}% cancelled.</p>` : ''}` : '<p>Attendance context is unavailable for this period.</p>'}${isDemo ? '<p>Preview figures include fictional sample records and are not clinical evidence.</p>' : ''}</section>
      ${state.overviewErrors.length ? `<p class="notice notice-warning">Some analytics could not be loaded: ${esc(state.overviewErrors.join(', '))}.</p>` : ''}
    </div>`;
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
        ${isDemo ? '<div class="notice notice-info">Preview data only: this browser uses synthetic sample records and is not connected to the live database.</div>' : ''}
        <form class="card analytics-period" id="analytics-period" novalidate>
          <div><h2>Reporting period</h2><p>Choose a date range of up to 366 days. Completed sessions count entries marked completed, including any fictional samples.</p></div>
          ${inputField({ name: 'start', label: 'From', type: 'date', value: state.start, required: true })}
          ${inputField({ name: 'end', label: 'To', type: 'date', value: state.end, required: true })}
          <button type="submit" class="btn btn-secondary">Apply period</button>
          <button type="button" class="btn btn-primary" data-print-overview>Generate PDF report</button>
          <button type="button" class="btn btn-secondary" data-csv-analytics>Download CSV</button>
        </form>
        <div id="analytics-report-content" class="analytics-overview">
          <div class="notice notice-warning analytics-sample-notice" role="note"><strong>Sample data notice</strong><p>${esc(sampleDataNotice(isDemo))}</p></div>
          <section class="card analytics-introduction"><h2>About analytics and reports</h2><p>Overall, the analytics model transforms recorded appointment, dialysis session, and scheduling information into understandable operational summaries and rule-based recommendations. Through the dashboard, authorized personnel can monitor the center’s activities, identify scheduling patterns, and make more informed administrative decisions. The accuracy of the presented results depends on the completeness and correctness of the records maintained in the system.</p></section>
          ${overviewDashboard()}
        </div>
      </div>`;

    $('#analytics-period', container)?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = formData(form);
      if (!values.start || !values.end || values.start > values.end || (Date.parse(`${values.end}T00:00:00Z`) - Date.parse(`${values.start}T00:00:00Z`)) / 86400000 > 366) {
        setFormMessage(form, 'Choose a valid date range of up to 366 days.', 'error'); return;
      }
      const old = { start: state.start, end: state.end };
      state.start = values.start; state.end = values.end;
      const button = form.querySelector('[type=submit]');
      await withButton(button, async () => {
        try { await loadAll(); render(); } catch (error) { Object.assign(state, old); setFormMessage(form, error.message || 'Unable to load analytics.', 'error'); }
      }, { label: 'Loading…' });
    });
    $('[data-print-overview]', container)?.addEventListener('click', () => {
      const report = $('#analytics-report-content', container);
      printReport({ title: 'Analytics and prescriptive report', subtitle: `${state.start} – ${state.end}`, preparedBy: api.context.displayName, content: report.innerHTML,
        customStyles: '.panel-grid,.chart-grid,.analytics-three-grid,.analytics-recommendations{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}.card{border:1px solid #dce5f0;border-radius:8px;padding:12px;break-inside:avoid}.chart svg{width:100%;height:auto}.chart-legend span,.donut-legend li{display:inline-block;margin-right:10px}.chart-legend i,.donut-legend i{display:inline-block;width:9px;height:9px;margin-right:4px}.donut{width:140px}.donut-legend{list-style:none;padding:0}.analytics-sample-notice{border:1px solid #bc8530;background:#fff8e8;padding:10px}.analytics-sample-notice p{margin:4px 0 0}.recommendation-empty{grid-column:1 / -1}.recommendation-evidence{padding:10px;border-left:3px solid #a6c6e7}.recommendation-evidence p{margin:4px 0}.analytics-overview-heading{margin-top:20px}.analytics-overview-heading p{margin:0}.chart-label{font-size:11px}.badge{font-size:10px}.state-empty{padding:10px}' });
    });
    $('[data-csv-analytics]', container)?.addEventListener('click', () => downloadAnalyticsCSV(b, undefined, sampleDataNotice(isDemo)));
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
      'staff-management-and-roles': { render: renderStaffManagement },
      'system-configuration': { render: renderSystemConfiguration },
      'analytics-and-reports': { render: renderAnalytics },
      'audit-logs': { render: renderAuditLogs }
    }
  });
}

init().catch((error) => {
  const app = $('#app');
  if (app) app.innerHTML = `<div class="state-card state-error" style="margin:2rem"><span class="state-icon">!</span><h3>Unable to open Administrator Panel</h3><p>${esc(error.message)}</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Go to Log In</a></div>`;
  console.error(error);
});
