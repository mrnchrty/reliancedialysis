// Staff — Dashboard, Appointment Management, Machine Management and Patient Record.
// Document verification, recurring suggestions, sessions and notifications are integrated here.
import {
  $, $$, esc, formatDate, formatDateTime, formatTime, shortId, badge,
  manilaTodayISO, addDays, parseISODate, selectField, inputField, textareaField,
  checkboxField, formData, createSearchSelect, SELECT_PLACEHOLDER, keepSearchFocus
} from '../core/dom.js';
import { getSupabase, rpc } from '../core/supabase.js';
import { isStaffVisibleAppointment } from '../core/staff-visibility.js';
import { recurringPreviewDates } from './appointment-review.js';
import { guardRole } from '../core/auth.js';
import { setupPanel } from '../core/layout.js';
import { slotDisplay, prettyDocumentType, configTimeSlots, configOperatingDays, WEEKDAY_NAMES, MUNICIPALITIES, MATCHED_MUNICIPALITY_SOURCE } from '../core/forms.js';
import { renderMonthCalendar, monthDate } from '../core/calendar.js';
import { openDocument, signedDocumentUrl, renderDocumentStatus, documentMeta, uploadAuthorizedMedicalFile } from '../core/documents.js';
import {
  toast, openModal, confirmDialog, renderTable, renderKeyValue,
  rawHtml, renderSectionHeader, renderStatCard, validateForm, setFormMessage, withButton, showLoading
} from '../core/ui.js';
import { printAppointmentReport, printPatientRecordReport } from '../core/reports.js';
import {
  openComposeEmailModal, staffEmailTemplates,
  appointmentEmailDraft
} from '../core/email-workspace.js';

const SIDEBAR = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'appointment-management', label: 'Appointment Management', icon: '▤' },
  { id: 'machine-management', label: 'Machine Management', icon: '⚙' },
  { id: 'patient-record', label: 'Patient Record', icon: '▧' }
];

async function selectOrThrow(builder) {
  const { data, error } = await builder;
  if (error) throw new Error(error.message);
  return data || [];
}

async function loadOpsData() {
  const client = await getSupabase();
  const [config, patients, appointments, machines] = await Promise.all([
    rpc('get_system_config'),
    selectOrThrow(client.from('patients').select('patient_id,user_id,email,full_name,contact_number,account_status').order('full_name')),
    selectOrThrow(client.from('appointments').select('*').order('created_at', { ascending: false })),
    selectOrThrow(client.from('dialysis_machines').select('*').order('machine_code'))
  ]);
  return {
    config,
    patients,
    patientsById: new Map(patients.map((p) => [p.patient_id, p])),
    appointments: appointments.filter(isStaffVisibleAppointment),
    machines,
    machinesById: new Map(machines.map((m) => [m.machine_id, m]))
  };
}

function appointmentBadges(appt) {
  const parts = [appt.is_cancelled ? badge('Cancelled', 'danger') : badge(appt.appointment_status)];
  if (appt.reschedule_requested) parts.push(badge('Reschedule pending', 'warning'));
  if (appt.cancellation_request?.status === 'Pending') parts.push(badge('Cancellation pending', 'warning'));
  if (appt.correction_request?.document_type) parts.push(badge('Correction requested', 'warning'));
  return parts.join(' ');
}

function machineLabel(machine) {
  return `${machine.machine_code} — ${machine.machine_name}`;
}

function eligibleMachines(machines) {
  return machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
}

async function openVerifyDocumentModal(doc, api, reload) {
  const modal = openModal({
    title: 'Verify document',
    subtitle: `${prettyDocumentType(doc.document_type)} · ${doc.file_name}`,
    content: `<form id="verify-doc-form" novalidate><div class="form-grid">
      ${selectField({ name: 'status', label: 'Verification status', options: ['Verified', 'Needs Correction', 'Rejected'], value: 'Verified', required: true })}
      ${textareaField({ name: 'remarks', label: 'Staff remarks', required: false, placeholder: 'Required for Needs Correction or Rejected', rows: 4, className: 'span-2' })}
    </div></form>`,
    actions: [
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: 'Save verification', class: 'btn-primary', close: false,
        onClick: async (apiModal) => {
          const form = $('#verify-doc-form', apiModal.body);
          if (!validateForm(form)) return false;
          const data = formData(form);
          if (data.status !== 'Verified' && !String(data.remarks || '').trim()) {
            setFormMessage(form, 'Remarks are required when requesting correction or rejecting a document.', 'error');
            return false;
          }
          try {
            await rpc('verify_document', { p_document_id: doc.document_id, p_status: data.status, p_remarks: String(data.remarks || '').trim() || null });
            toast('Document verification saved.', 'success');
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

async function openRecordSessionModal(appointment, api, reload) {
  const config = await rpc('get_system_config');
  const today = manilaTodayISO();
  const modal = openModal({
    title: 'Record dialysis session',
    subtitle: `Appointment ${shortId(appointment.appointment_id)} · Session weights are separate from general profile weight.`,
    size: 'large',
    content: `<form id="session-form" novalidate><div class="form-grid">
      ${inputField({ name: 'treatment_date', label: 'Treatment date', type: 'date', value: appointment.confirmed_date || appointment.requested_date || today, required: true })}
      ${inputField({ name: 'start_time', label: 'Actual start time', type: 'time', value: appointment.confirmed_start_time || appointment.requested_start_time || '08:00', required: true })}
      ${inputField({ name: 'end_time', label: 'Actual end time', type: 'time', value: appointment.confirmed_end_time || appointment.requested_end_time || '11:00', required: true })}
      ${inputField({ name: 'pre_weight', label: 'Pre-dialysis weight (kg)', type: 'number', step: '0.01', min: '0', required: false })}
      ${inputField({ name: 'post_weight', label: 'Post-dialysis weight (kg)', type: 'number', step: '0.01', min: '0', required: false })}
      ${inputField({ name: 'bp_pre', label: 'Blood pressure (pre)', required: false, placeholder: 'e.g. 120/80' })}
      ${inputField({ name: 'bp_post', label: 'Blood pressure (post)', required: false, placeholder: 'e.g. 118/78' })}
      ${inputField({ name: 'ultrafiltration', label: 'Ultrafiltration volume (L)', type: 'number', step: '0.01', min: '0', required: false })}
      ${selectField({ name: 'session_status', label: 'Session status', options: ['Completed', 'In Progress', 'Terminated Early'], value: 'Completed', required: true })}
      ${selectField({ name: 'attendance_flag', label: 'Attendance outcome', options: ['Attended', { value: 'No-Show', label: 'Missed' }, 'Scheduled'], value: 'Attended', required: true })}
      ${textareaField({ name: 'treatment_notes', label: 'Treatment notes', required: false, rows: 3, className: 'span-2' })}
      ${textareaField({ name: 'patient_visible_notes', label: 'Patient-visible notes', required: false, rows: 3, className: 'span-2' })}
      ${checkboxField({ name: 'is_released', label: 'Release to patient now', checked: false, hint: 'Patients see released sessions only.' })}
      ${textareaField({ name: 'released_remarks', label: 'Release remarks', required: false, rows: 2, className: 'span-2' })}
    </div></form>`,
    actions: [
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: 'Save session', class: 'btn-primary', close: false,
        onClick: async (apiModal) => {
          const form = $('#session-form', apiModal.body);
          if (!validateForm(form)) return false;
          const data = formData(form);
          try {
            await rpc('record_dialysis_session', {
              p_appointment_id: appointment.appointment_id,
              p_treatment_date: data.treatment_date,
              p_start_time: data.start_time,
              p_end_time: data.end_time,
              p_pre_weight: data.pre_weight === '' ? null : Number(data.pre_weight),
              p_post_weight: data.post_weight === '' ? null : Number(data.post_weight),
              p_bp_pre: String(data.bp_pre || '').trim() || null,
              p_bp_post: String(data.bp_post || '').trim() || null,
              p_ultrafiltration: data.ultrafiltration === '' ? null : Number(data.ultrafiltration),
              p_session_status: data.session_status,
              p_treatment_notes: String(data.treatment_notes || '').trim() || null,
              p_patient_visible_notes: String(data.patient_visible_notes || '').trim() || null,
              p_is_released: Boolean(data.is_released),
              p_released_remarks: String(data.released_remarks || '').trim() || null,
              p_attendance_flag: data.attendance_flag
            });
            toast('Dialysis session recorded.', 'success');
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

// Attendance label shown to staff (No-Show is displayed as Missed).
function attendanceLabel(flag) {
  if (!flag) return 'Scheduled';
  return flag === 'No-Show' ? 'Missed' : flag;
}

async function openStaffAppointmentDetail(appointmentId, api, reload) {
  const detail = await rpc('get_appointment_detail', { p_appointment_id: appointmentId });
  const ops = await loadOpsData();
  const a = detail.appointment || {};
  if (!isStaffVisibleAppointment(a)) throw new Error('This appointment is no longer available.');
  const p = detail.patient || {};
  const m = detail.medical_profile || {};
  const machine = detail.machine || {};
  const config = detail.config || ops.config;
  const slots = configTimeSlots(config);
  const machines = eligibleMachines(ops.machines);
  const reschedule = a.reschedule_request || {};
  const cancellation = a.cancellation_request || {};
  const slotOptions = slots.map((s) => ({ value: s.id, label: s.display || s.label || s.id }));
  const machineOptions = machines.map((mm) => ({ value: mm.machine_id, label: machineLabel(mm) }));

  const pendingDocs = (detail.documents || []).filter((d) => d.is_current !== false && ['Pending', 'Needs Correction'].includes(d.verification_status)).length;
  const decidable = !a.is_cancelled && ['Pending', 'Under Review'].includes(a.appointment_status);
  const patientCard = `<section class="card"><div class="card-header"><div><h2><span>2.</span> Patient information</h2></div>${p.email ? '<button type="button" class="btn btn-secondary btn-small" data-email-patient-appt>Email patient</button>' : ''}</div>${renderKeyValue([
    ['Patient ID', shortId(p.patient_id)], ['Full name', p.full_name], ['Email', p.email], ['Date of birth', formatDate(p.date_of_birth)],
    ['Sex', p.sex_other || p.sex], ['Contact', p.contact_number], ['Address', p.address]
  ])}</section>`;
  const medicalCard = `<section class="card"><div class="card-header"><div><h2><span>3.</span> Medical profile</h2><p>Baseline weight is separate from session weights.</p></div></div>${renderKeyValue([
    ['Diagnosis', m.diagnosis], ['Blood type', m.blood_type],
    ['Baseline weight', m.weight ? `${m.weight} kg` : null], ['Recurring days', Array.isArray(m.recurring_days) ? m.recurring_days.join(', ') : null], ['Preferred time', m.preferred_time ? slotDisplay(config, m.preferred_time) : null]
  ])}</section>`;

  const content = `
    <button type="button" class="staff-review-back" data-review-back>← Back to appointment requests</button>
    ${a.is_cancelled ? '<div class="notice notice-danger">Processed cancellation is recorded. Original details and history are preserved.</div>' : ''}
    ${cancellation?.status === 'Pending' ? `<div class="notice notice-warning">Pending cancellation request: ${esc(cancellation.reason || 'No reason specified')}</div>` : ''}
    <div class="appt-detail-status">${appointmentBadges(a)}</div>

    <section class="card staff-review-card">
      <div class="card-header"><div><h2><span>1.</span> Requested date and time</h2></div></div>
      ${renderKeyValue([
        ['Requested date', formatDate(a.requested_date, true)],
        ['Preferred time', slotDisplay(config, a.requested_time)],
        ['Submitted', formatDateTime(a.created_at)],
        ...(a.confirmed_date ? [['Confirmed date', formatDate(a.confirmed_date, true)], ['Confirmed time', `${formatTime(a.confirmed_start_time)} – ${formatTime(a.confirmed_end_time)}`]] : [])
      ])}
      ${a.reschedule_requested ? `<div class="notice notice-warning">Reschedule requested: ${esc(reschedule.new_date || '')} · ${esc(slotDisplay(config, reschedule.new_time || ''))}${reschedule.reason ? ` · ${esc(reschedule.reason)}` : ''}</div>` : ''}
    </section>
    ${patientCard}
    ${medicalCard}

    <section class="card staff-review-card">
      <div class="card-header"><div><h2><span>4.</span> Submitted documents${pendingDocs ? ` (${pendingDocs} pending)` : ''}</h2><p>Select Preview to check each file before deciding. Verification is a separate action.</p></div></div>
      <div class="staff-review-documents">
        <div>${renderTable({
          columns: [
            { label: 'Category', render: (d) => esc(prettyDocumentType(d.document_type)) },
            { label: 'File', render: (d) => esc(d.file_name) },
            { label: 'Status', render: (d) => renderDocumentStatus(d) },
            { label: 'Actions', render: (d) => `<button type="button" class="btn btn-secondary btn-small" data-doc-preview="${esc(d.document_id)}">Preview</button> <button type="button" class="btn btn-ghost btn-small" data-doc-download="${esc(d.document_id)}">Download</button> <button type="button" class="btn btn-secondary btn-small" data-doc-verify="${esc(d.document_id)}">Verify</button>` }
          ], rows: detail.documents || [], emptyTitle: 'No documents returned', emptyMessage: 'No documents were returned for this appointment.'
        })}</div>
        <div class="staff-review-preview"><h3 data-preview-title>Document preview</h3><div class="staff-review-preview-body" data-preview-body><p>Select a document to preview it here.</p></div><p class="field-hint">Private preview links expire after 60 seconds. Select Preview again to refresh.</p></div>
      </div>
    </section>

    ${a.reschedule_requested || cancellation?.status === 'Pending' ? `<section class="card"><div class="card-header"><div><h2>Pending requests</h2><p>Review the patient's request before deciding.</p></div></div>
      ${a.reschedule_requested ? `<details class="action-accordion"><summary>Process reschedule</summary>
        <form id="reschedule-process-form" novalidate><div class="form-grid">
          ${selectField({ name: 'action', label: 'Reschedule action', options: [{ value: 'approve', label: 'Approve' }, { value: 'deny', label: 'Deny' }], required: true })}
          ${selectField({ name: 'machine_id', label: 'Machine (required if confirmed)', options: machineOptions, required: false })}
          ${textareaField({ name: 'remarks', label: 'Staff remarks', required: false, rows: 2, className: 'span-2' })}
        </div><div class="form-actions"><button type="button" class="btn btn-secondary" data-process-reschedule>Process reschedule</button></div></form>
      </details>` : ''}
      ${cancellation?.status === 'Pending' ? `<details class="action-accordion"><summary>Process cancellation</summary>
        <form id="cancellation-process-form" novalidate><div class="form-grid">
          ${selectField({ name: 'action', label: 'Cancellation action', options: [{ value: 'approve', label: 'Approve and release capacity' }, { value: 'deny', label: 'Deny' }], required: true })}
          ${textareaField({ name: 'remarks', label: 'Staff remarks', required: false, rows: 2 })}
        </div><div class="form-actions"><button type="button" class="btn btn-secondary" data-process-cancellation>Process cancellation</button></div></form>
      </details>` : ''}
    </section>` : ''}`;

  const modal = openModal({
    title: `Appointment ${shortId(a.appointment_id)}`,
    subtitle: 'Review the request, then confirm or reject it.',
    size: 'large',
    content,
    actions: []
  });

  modal.dialog.classList.add('staff-appointment-review', 'ad-modal', 'staff-summary-modal');
  const summaryHead = document.createElement('div');
  summaryHead.className = 'ad-head';
  summaryHead.innerHTML = `<div class="ad-head-top"><div><p class="ad-kicker">Appointment · Ref ${esc(shortId(a.appointment_id))}</p><h2 class="ad-title">${esc(formatDate(a.confirmed_date || a.requested_date, true))}</h2><p class="ad-sub">${esc(p.full_name || 'Patient')} · ${esc(a.confirmed_start_time ? `${formatTime(a.confirmed_start_time)} – ${formatTime(a.confirmed_end_time)}` : slotDisplay(config, a.requested_time))}</p></div><div class="ad-head-right">${a.is_cancelled ? badge('Cancelled', 'danger') : badge(a.appointment_status)}<button type="button" class="ad-close" aria-label="Close appointment">×</button></div></div>`;
  summaryHead.querySelector('.ad-close').addEventListener('click', () => modal.close());
  modal.dialog.insertBefore(summaryHead, modal.dialog.querySelector('.modal-header'));
  $('[data-review-back]', modal.body)?.addEventListener('click', () => modal.close());

  function openConfirmDialog() {
    const today = manilaTodayISO();
    const horizon = addDays(today, 28);
    const initialStart = a.requested_date >= today && a.requested_date <= horizon ? a.requested_date : today;
    const dialog = openModal({
      title: `Confirm appointment ${shortId(a.appointment_id)}`,
      subtitle: `${p.full_name || ''} · requested ${formatDate(a.requested_date, true)}`,
      size: 'large',
      content: `<p class="inline-note">Confirm the requested schedule with the patient. If it changes, record their agreement in staff remarks. Machine status does not guarantee availability for the selected slot; capacity is checked on confirmation.</p>
        <form id="decide-confirm-form" novalidate><h3>Assign machine</h3><div class="form-grid staff-review-three">
        ${selectField({ name: 'machine_id', label: 'Dialysis machine', options: machineOptions, required: true })}
        ${inputField({ name: 'confirmed_date', label: 'Confirmed date', type: 'date', value: a.confirmed_date || a.requested_date, required: true })}
        ${selectField({ name: 'slot_id', label: 'Confirmed time slot', options: slotOptions, value: a.requested_time, required: true })}
        ${textareaField({ name: 'remarks', label: 'Staff remarks', required: false, rows: 2, className: 'span-2' })}
        </div><section class="staff-recurring-panel"><h3>Recurring requests</h3><p>Optional. Confirm the schedule with the patient before generating requests. These are pending requests, not confirmed sessions.</p>
        ${checkboxField({ name: 'generate_recurring', label: 'Generate recurring requests after confirmation' })}
        <div data-recurring-fields hidden><p class="field-hint">Changing the verified schedule may withdraw existing future pending recurring requests. Dates shown are candidates; conflicts and capacity are checked by the server.</p>
        <fieldset class="staff-recurring-days"><legend>Recurring days</legend>${configOperatingDays(config).map((day) => `<label><input type="checkbox" name="recurring_days" value="${esc(WEEKDAY_NAMES[day])}" ${(m.recurring_days || []).includes(WEEKDAY_NAMES[day]) ? 'checked' : ''}> ${esc(WEEKDAY_NAMES[day].slice(0, 3))}</label>`).join('')}</fieldset>
        <div class="form-grid staff-review-three">
          ${selectField({ name: 'recurring_time', label: 'Preferred time', options: slotOptions, value: m.preferred_time || a.requested_time })}
          ${inputField({ name: 'recurring_start', label: 'Start date', type: 'date', value: initialStart })}
          ${inputField({ name: 'recurring_end', label: 'End date (within 4 weeks)', type: 'date', value: horizon })}
        </div>${checkboxField({ name: 'schedule_verified', label: 'I verified these recurring days and time with the patient.' })}
        <div data-recurring-preview class="staff-recurring-preview" aria-live="polite"></div></div></section></form>`, actions: [], dismissible: false
    });
    const form = $('#decide-confirm-form', dialog.body);
    const recurringFields = $('[data-recurring-fields]', form);
    const refreshPreview = () => {
      const enabled = form.querySelector('[name="generate_recurring"]').checked;
      recurringFields.hidden = !enabled;
      if (!enabled) return;
      const days = [...form.querySelectorAll('[name="recurring_days"]:checked')].map((field) => field.value);
      const dates = recurringPreviewDates(form.querySelector('[name="recurring_start"]').value, form.querySelector('[name="recurring_end"]').value, days, today);
      $('[data-recurring-preview]', form).innerHTML = dates.length ? `<strong>Candidate dates: ${dates.length}</strong><div>${dates.map((date) => `<span>${esc(formatDate(date))}</span>`).join('')}</div>` : '<p class="field-hint">Select days and a valid date range within the next four weeks.</p>';
    };
    form.addEventListener('change', refreshPreview);
    refreshPreview();
    let submitting = false;
    dialog.setActions([
      { label: 'Cancel', class: 'btn-secondary' },
      { label: 'Confirm appointment', class: 'btn-primary', close: false, onClick: async () => {
        if (submitting || !validateForm(form)) return false;
        const data = formData(form);
        const slot = slots.find((sl) => sl.id === data.slot_id);
        if (!slot) { setFormMessage(form, 'Select a configured time slot.', 'error'); return false; }
        if ((data.confirmed_date !== a.requested_date || data.slot_id !== a.requested_time) && !String(data.remarks || '').trim()) { setFormMessage(form, 'Record the patient’s agreement in staff remarks when confirming a different schedule.', 'error'); return false; }
        const days = data.recurring_days == null ? [] : Array.isArray(data.recurring_days) ? data.recurring_days : [data.recurring_days];
        if (data.generate_recurring && (!data.schedule_verified || !days.length || !data.recurring_time || !recurringPreviewDates(data.recurring_start, data.recurring_end, days, today).length)) {
          setFormMessage(form, 'Verify the recurring schedule with the patient and select valid days, time and dates within four weeks.', 'error'); return false;
        }
        submitting = true;
        const buttons = [...dialog.footer.querySelectorAll('button')];
        buttons.forEach((button) => { button.disabled = true; });
        try {
          await rpc('assign_machine_and_confirm_appointment', { p_appointment_id: a.appointment_id, p_machine_id: data.machine_id,
            p_confirmed_date: data.confirmed_date, p_start_time: slot.start_time, p_end_time: slot.end_time,
            p_remarks: String(data.remarks || '').trim() || null, p_slot_id: slot.id });
        } catch (error) { setFormMessage(form, error.message || 'Unable to confirm this appointment.', 'error'); submitting = false; buttons.forEach((button) => { button.disabled = false; }); return false; }
        let message = 'Appointment confirmed and machine assigned.';
        let type = 'success';
        if (data.generate_recurring) {
          try {
            const result = await rpc('generate_recurring_appointments', { p_patient_id: a.patient_id, p_recurring_days: days, p_preferred_time: data.recurring_time, p_start_date: data.recurring_start, p_end_date: data.recurring_end });
            message += ` Generated ${Array.isArray(result.generated) ? result.generated.length : 0} pending recurring request(s); skipped ${Array.isArray(result.skipped) ? result.skipped.length : 0}${result.schedule_changed ? `; withdrew ${Number(result.superseded || 0)} earlier pending request(s)` : ''}.`;
          } catch (error) { type = 'error'; message += ` Recurring request generation could not be verified: ${error.message || 'unknown error'}. The appointment is confirmed. Check existing recurring requests before trying again.`; }
        }
        dialog.close(); modal.close();
        try { await reload(); } catch { message += ' Refresh the appointment list to see the latest status.'; }
        toast(message, type);
        return false;
      } }
    ]);
  }

  function openRejectDialog() {
    const dialog = openModal({
      title: `Reject appointment ${shortId(a.appointment_id)}`,
      subtitle: `${p.full_name || ''} · ${formatDate(a.requested_date, true)} · ${slotDisplay(config, a.requested_time)}`,
      size: 'medium',
      content: `<form id="decide-reject-form" novalidate><div class="form-grid">
        ${textareaField({ name: 'remarks', label: 'Reason for rejection', required: true, rows: 3, placeholder: 'Write why this appointment is rejected', className: 'span-2' })}
      </div><p class="field-hint">A note is required before the appointment can be rejected.</p></form>`,
      actions: []
    });
    dialog.setActions([
      { label: 'Cancel', class: 'btn-secondary' },
      { label: 'Reject appointment', class: 'btn-danger', close: false, onClick: async () => {
        const form = $('#decide-reject-form', dialog.body);
        if (!validateForm(form)) return false;
        const reason = String(formData(form).remarks || '').trim();
        if (!reason) { setFormMessage(form, 'A reason is required when rejecting an appointment.', 'error'); return false; }
        try { await rpc('set_appointment_status', { p_appointment_id: a.appointment_id, p_status: 'Rejected', p_remarks: reason }); }
        catch (error) { setFormMessage(form, error.message || 'Unable to reject this appointment.', 'error'); return false; }
        dialog.close();
        modal.close();
        await reload();
        toast('Appointment rejected.', 'success');
      } }
    ]);
  }

  modal.setActions(decidable
    ? [
        { label: 'Reject', class: 'btn-secondary', close: false, onClick: () => openRejectDialog() },
        { label: 'Confirm', class: 'btn-primary', close: false, onClick: () => openConfirmDialog() }
      ]
    : [{ label: 'Close', class: 'btn-secondary' }]);

  const reloadAndClose = async () => { modal.close(); await reload(); };
  $('[data-process-reschedule]', modal.body)?.addEventListener('click', async (event) => {
    const form = $('#reschedule-process-form', modal.body);
    if (!validateForm(form)) return;
    const data = formData(form);
    if (data.action === 'approve' && a.appointment_status === 'Confirmed' && !data.machine_id) { setFormMessage(form, 'Select an available machine before approving a reschedule for a confirmed appointment.', 'error'); return; }
    await withButton(event.currentTarget, async () => {
      await rpc('process_reschedule_request', {
        p_appointment_id: a.appointment_id,
        p_action: data.action,
        p_machine_id: data.machine_id || null,
        p_remarks: String(data.remarks || '').trim() || null
      });
      toast('Reschedule request processed.', 'success');
      await reloadAndClose();
    }, { label: 'Processing…' });
  });
  $('[data-process-cancellation]', modal.body)?.addEventListener('click', async (event) => {
    const form = $('#cancellation-process-form', modal.body);
    if (!validateForm(form)) return;
    const data = formData(form);
    await withButton(event.currentTarget, async () => {
      await rpc('process_cancellation_request', { p_appointment_id: a.appointment_id, p_action: data.action, p_remarks: String(data.remarks || '').trim() || null });
      toast('Cancellation request processed.', 'success');
      await reloadAndClose();
    }, { label: 'Processing…' });
  });
  let previewSequence = 0;
  $$('[data-doc-preview]', modal.body).forEach((button) => button.addEventListener('click', async () => {
    const doc = (detail.documents || []).find((d) => d.document_id === button.dataset.docPreview);
    if (!doc) return;
    const title = $('[data-preview-title]', modal.body), preview = $('[data-preview-body]', modal.body);
    const sequence = ++previewSequence;
    title.textContent = `Preview: ${prettyDocumentType(doc.document_type)}`;
    preview.textContent = 'Loading secure preview…';
    try {
      const url = await signedDocumentUrl(doc);
      if (!modal.dialog.open || sequence !== previewSequence) return;
      const element = document.createElement(String(doc.mime_type || '').startsWith('image/') ? 'img' : 'iframe');
      element.referrerPolicy = 'no-referrer';
      element.src = url;
      if (element.tagName === 'IMG') element.alt = `Preview of ${doc.file_name || 'document'}`;
      else element.title = `Preview of ${doc.file_name || 'document'}`;
      preview.replaceChildren(element);
    } catch (error) { if (sequence === previewSequence && modal.dialog.open) preview.textContent = error.message || 'Unable to open this private document.'; }

  }));
  $$('[data-doc-download]', modal.body).forEach((button) => button.addEventListener('click', async () => {
    const doc = (detail.documents || []).find((d) => d.document_id === button.dataset.docDownload);
    if (doc) await openDocument(doc, 'download');
  }));
  $$('[data-doc-verify]', modal.body).forEach((button) => button.addEventListener('click', async () => {
    const doc = (detail.documents || []).find((d) => d.document_id === button.dataset.docVerify);
    if (doc) await openVerifyDocumentModal(doc, api, async () => { modal.close(); await reload(); await openStaffAppointmentDetail(appointmentId, api, reload); });
  }));
  $('[data-email-patient-appt]', modal.body)?.addEventListener('click', () => {
    openComposeEmailModal({
      ...appointmentEmailDraft(detail, config, api.context.displayName),
      templates: staffEmailTemplates(api.context.displayName)
    });
  });
  return modal;
}

async function renderDashboard(container, api) {
  showLoading(container, 'Loading staff dashboard…');
  const client = await getSupabase();
  const [stats, ops, documentRows] = await Promise.all([
    rpc('get_staff_dashboard_stats'),
    loadOpsData(),
    selectOrThrow(client.from('patient_documents').select('patient_id,document_type,verification_status,is_current').eq('is_current', true))
  ]);
  const requiredDocs = Array.isArray(ops.config.required_document_types) ? ops.config.required_document_types : [];
  const verifiedFor = (patientId) => requiredDocs.filter((type) => documentRows.some((d) => d.patient_id === patientId && d.document_type === type && d.verification_status === 'Verified')).length;
  const openRequests = ops.appointments
    .filter((a) => !a.is_cancelled && ['Pending', 'Under Review'].includes(a.appointment_status))
    .sort(byOldestFirst)
    .slice(0, 10);
  const requestLabel = (a) => (a.cancellation_request?.status === 'Pending' ? 'Cancellation requested' : a.reschedule_requested ? 'Reschedule requested' : 'New request');
  container.innerHTML = `
    ${renderSectionHeader({ eyebrow: 'Staff', title: 'Dashboard', subtitle: `Good day, ${api.context.displayName}. Appointment requests and document verification.` })}
    <div class="panel-stack">
      <div class="panel-grid four">
        ${renderStatCard({ label: "Today's appointments", value: stats.todays_appointments ?? 0, note: formatDate(stats.today) })}
        ${renderStatCard({ label: 'Pending requests', value: stats.new_requests ?? 0, note: 'Submitted', tone: 'amber' })}
        ${renderStatCard({ label: 'Under review', value: stats.under_review ?? 0, note: 'Being checked by staff' })}
        ${renderStatCard({ label: 'Documents to verify', value: stats.documents_awaiting_verification ?? 0, note: 'Verification pending', tone: 'red' })}
      </div>
      <section class="card dash-requests">
        <div class="card-header"><div><h2>Appointment requests</h2><p>Oldest first. Open a request to review it.</p></div></div>
        ${renderTable({
          columns: [
            { label: 'Ref', render: (a) => `<strong>${esc(shortId(a.appointment_id))}</strong>` },
            { label: 'Patient', render: (a) => esc((ops.patientsById.get(a.patient_id) || {}).full_name || '—') },
            { label: 'Requested date and time', render: (a) => `${esc(formatDate(a.requested_date, true))}<small class="field-hint">${esc(slotDisplay(ops.config, a.requested_time))}</small>` },
            { label: 'Status', render: (a) => badge(a.appointment_status, a.appointment_status === 'Pending' ? 'warning' : 'neutral') },
            { label: 'Request', render: (a) => esc(requestLabel(a)) },
            { label: 'Documents', render: (a) => `${verifiedFor(a.patient_id)} of ${requiredDocs.length} verified` },
            { label: 'Action', className: 'actions', render: (a) => `<button type="button" class="btn btn-primary btn-small" data-open-request="${esc(a.appointment_id)}">Open</button>` }
          ],
          rows: openRequests,
          emptyTitle: 'No open requests',
          emptyMessage: 'New appointment requests will appear here.'
        })}
      </section>
    </div>`;
  $$('[data-open-request]', container).forEach((button) => button.addEventListener('click', () => api.navigate('appointment-management', { appointment_id: button.dataset.openRequest })));
}


const APPT_PAGE_SIZE = 10;

// Oldest requested date first, then earliest slot.
function byOldestFirst(a, b) {
  return String(a.requested_date).localeCompare(String(b.requested_date)) || String(a.requested_time || '').localeCompare(String(b.requested_time || ''));
}

async function renderAppointmentManagement(container, api) {
  showLoading(container, 'Loading appointment management…');
  let ops = await loadOpsData();
  const state = {
    month: monthDate(parseISODate(manilaTodayISO()).getUTCFullYear(), parseISODate(manilaTodayISO()).getUTCMonth()),
    selectedDate: '',
    search: '',
    status: '',
    quick: '',
    thisWeek: false,
    page: 1
  };

  function filteredAppointments() {
    const needle = state.search.trim().toLowerCase();
    const todayIso = manilaTodayISO();
    const dow = parseISODate(todayIso).getUTCDay();
    const weekStart = addDays(todayIso, -((dow + 6) % 7));
    const weekEnd = addDays(weekStart, 6);
    return ops.appointments.filter((a) => {
      const patient = ops.patientsById.get(a.patient_id) || {};
      if (state.selectedDate && String(a.requested_date).slice(0, 10) !== state.selectedDate) return false;
      if (state.status && (a.is_cancelled ? 'Cancelled' : a.appointment_status) !== state.status) return false;
      const requestDay = String(a.requested_date).slice(0, 10);
      if (state.thisWeek && (requestDay < weekStart || requestDay > weekEnd)) return false;
      if (state.quick === 'needs' && (a.is_cancelled || !['Pending', 'Under Review'].includes(a.appointment_status))) return false;
      if (state.quick === 'reschedule' && !a.reschedule_requested) return false;
      if (state.quick === 'cancellation' && !a.is_cancelled && a.cancellation_request?.status !== 'Pending') return false;
      if (state.quick === 'confirmed' && (a.is_cancelled || a.appointment_status !== 'Confirmed')) return false;
      if (state.quick === 'completed' && a.attendance_flag !== 'Attended') return false;
      if (!needle) return true;
      const haystack = `${a.appointment_id} ${patient.full_name || ''} ${patient.email || ''} ${a.appointment_status} ${a.requested_date} ${formatDate(a.requested_date, true)} ${formatDate(a.requested_date)} ${a.requested_time} ${slotDisplay(ops.config, a.requested_time)}`.toLowerCase();
      return haystack.includes(needle);
    });
  }

  function eventsByDate() {
    const map = {};
    for (const a of ops.appointments) {
      const date = String(a.requested_date || '').slice(0, 10);
      if (date) map[date] = (map[date] || 0) + 1;
    }
    return map;
  }

  function recurringForm() {
    const days = configOperatingDays(ops.config);
    const slots = configTimeSlots(ops.config);
    return `<section class="card">
      <div class="card-header"><div><h2>Recurring appointment suggestions</h2><p>Staff enter and verify the recurring days and time with the patient. Patient-entered values are not used. Requests are generated from today up to 4 weeks ahead and stay Pending until confirmed.</p></div></div>
      <form id="recurring-form" novalidate><div class="form-grid">
        <div class="form-field span-2"><label>Patient <span class="required" title="Required">*</span></label><div id="recurring-patient-select"></div><small class="field-error" aria-live="polite"></small></div>
        <div class="form-field span-2"><label>Recurring days <span class="required" title="Required">*</span></label><div class="checkbox-grid">${days.map((d) => `<label><input type="checkbox" name="recurring_days" value="${esc(WEEKDAY_NAMES[d])}" /> <span>${esc(WEEKDAY_NAMES[d])}</span></label>`).join('')}</div><small class="field-error" aria-live="polite"></small></div>
        ${selectField({ name: 'preferred_time', label: 'Preferred time', options: slots.map((s) => ({ value: s.id, label: s.display || s.label || s.id })), required: true })}
        ${inputField({ name: 'start_date', label: 'Start date', type: 'date', value: manilaTodayISO(), required: true, min: manilaTodayISO() })}
        ${inputField({ name: 'end_date', label: 'End date (up to 4 weeks ahead)', type: 'date', value: addDays(manilaTodayISO(), 28), max: addDays(manilaTodayISO(), 28), required: true })}
        <div class="form-field span-2"><label class="checkbox-field"><input type="checkbox" name="schedule_verified" /><span>I verified this recurring schedule with the patient. Changing the days or time withdraws unconfirmed requests from the previous schedule and is recorded in the schedule history.</span></label><small class="field-error" aria-live="polite"></small></div>
      </div><div class="form-actions"><button type="button" class="btn btn-primary" data-generate-recurring>Generate suggestions</button></div></form>
    </section>`;
  }

  function render() {
    const all = ops.appointments;
    const counts = {
      all: all.length,
      needs: all.filter((a) => !a.is_cancelled && ['Pending', 'Under Review'].includes(a.appointment_status)).length,
      reschedule: all.filter((a) => a.reschedule_requested).length,
      cancellation: all.filter((a) => a.cancellation_request?.status === 'Pending').length,
      confirmed: all.filter((a) => !a.is_cancelled && a.appointment_status === 'Confirmed').length,
      completed: all.filter((a) => a.attendance_flag === 'Attended').length
    };
    const filtered = filteredAppointments().sort(byOldestFirst);
    const pages = Math.max(1, Math.ceil(filtered.length / APPT_PAGE_SIZE));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * APPT_PAGE_SIZE;
    const rows = filtered.slice(start, start + APPT_PAGE_SIZE);
    const pills = [['', 'All requests', counts.all], ['needs', 'Needs action', counts.needs], ['reschedule', 'Reschedule', counts.reschedule], ['cancellation', 'Cancellations', counts.cancellation], ['confirmed', 'Confirmed', counts.confirmed], ['completed', 'Completed', counts.completed]];
    const today = manilaTodayISO();
    const hasFilters = Boolean(state.quick || state.search || state.status || state.selectedDate || state.thisWeek);
    const dayCount = state.selectedDate ? all.filter((a) => String(a.requested_date).slice(0, 10) === state.selectedDate).length : 0;

    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Staff', title: 'Appointment Management', subtitle: 'Monthly calendar, request list, document verification, rescheduling, cancellation, recurring suggestions and printable records.' })}
      <div class="panel-stack">
        <div class="appt-shell">
          <aside class="appt-side">
            <section class="card appt-cal-card"><div id="staff-calendar"></div>
              ${state.selectedDate
                ? `<div class="appt-day-summary"><strong>${esc(formatDate(state.selectedDate, true))}</strong><span>${dayCount} request${dayCount === 1 ? '' : 's'} on this day</span></div>`
                : '<p class="field-hint appt-day-hint">Select a day on the calendar to filter the list.</p>'}
            </section>
          </aside>
          <div class="appt-main">
            <section class="card">
              <div class="appt-pills" role="group" aria-label="Quick filters">
                ${pills.map(([key, label, n]) => `<button type="button" class="appt-pill ${state.quick === key ? 'is-active' : ''}" data-quick="${key}" aria-pressed="${state.quick === key}">${esc(label)} · ${n}</button>`).join('')}
              </div>
              <div class="appt-toolbar">
                <input id="appt-search" class="appt-search" type="search" aria-label="Search requests" value="${esc(state.search)}" placeholder="Search patient, email or ID" />
                <select id="appt-status" class="appt-select" aria-label="Show">
                  <option value="">Show: All requests</option>
                  ${['Pending', 'Under Review', 'Confirmed', 'Rejected'].map((s) => `<option value="${s}" ${state.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
                <button type="button" class="appt-today ${state.selectedDate === today ? 'is-active' : ''}" data-today>Today</button>
                <button type="button" class="appt-chip ${state.thisWeek ? 'is-active' : ''}" data-this-week aria-pressed="${state.thisWeek}">This week</button>
                ${hasFilters ? '<button type="button" class="btn btn-ghost btn-small" data-clear-filters>Clear filters</button>' : ''}
              </div>
              ${renderTable({
                columns: [
                  { label: 'Request', render: (a) => `<strong>${esc(shortId(a.appointment_id))}</strong>` },
                  { label: 'Patient', render: (a) => { const p = ops.patientsById.get(a.patient_id) || {}; return `<strong>${esc(p.full_name || '—')}</strong><small class="field-hint">${esc(p.email || '')}</small>`; } },
                  { label: 'Requested', render: (a) => `${esc(formatDate(a.requested_date))}<small class="field-hint">${esc(slotDisplay(ops.config, a.requested_time))}</small>` },
                  { label: 'Status', render: (a) => appointmentBadges(a) },
                  { label: 'Actions', className: 'actions', render: (a) => `<button type="button" class="btn btn-primary btn-small" data-view="${esc(a.appointment_id)}">Review</button><button type="button" class="btn btn-ghost btn-small" data-print="${esc(a.appointment_id)}">Print</button>` }
                ],
                rows,
                emptyTitle: 'No appointment requests match',
                emptyMessage: 'Adjust the calendar date, filters or search.'
              })}
              <div class="appt-footer">
                <span>${filtered.length ? `Showing ${start + 1}–${start + rows.length} of ${filtered.length} · Oldest first` : 'No requests to show'}</span>
                <div class="appt-pager">
                  <button type="button" class="appt-page appt-nav" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>‹ Prev</button>
                  ${Array.from({ length: pages }, (_, i) => `<button type="button" class="appt-page ${i + 1 === state.page ? 'is-active' : ''}" data-page="${i + 1}" aria-label="Page ${i + 1}">${i + 1}</button>`).join('')}
                  <button type="button" class="appt-page appt-nav" data-page="${state.page + 1}" ${state.page >= pages ? 'disabled' : ''}>Next ›</button>
                </div>
              </div>
            </section>
          </div>
        </div>
        ${recurringForm()}
      </div>`;

    renderMonthCalendar({
      container: $('#staff-calendar', container),
      monthDate: state.month,
      eventsByDate: eventsByDate(),
      selectedDate: state.selectedDate,
      onSelect: (date) => { state.selectedDate = state.selectedDate === date ? '' : date; state.page = 1; render(); },
      onMonthChange: (nextMonth) => { state.month = nextMonth; render(); }
    });

    $('#appt-search', container)?.addEventListener('input', (event) => { state.search = event.target.value; state.page = 1; keepSearchFocus(container, render); });
    $('#appt-status', container)?.addEventListener('change', (event) => { state.status = event.target.value; state.page = 1; render(); });
    $$('[data-quick]', container).forEach((button) => button.addEventListener('click', () => { state.quick = button.dataset.quick; state.page = 1; render(); }));
    $('[data-today]', container)?.addEventListener('click', () => { state.selectedDate = state.selectedDate === today ? '' : today; state.page = 1; render(); });
    $('[data-this-week]', container)?.addEventListener('click', () => { state.thisWeek = !state.thisWeek; state.page = 1; render(); });
    $('[data-clear-filters]', container)?.addEventListener('click', () => {
      Object.assign(state, { selectedDate: '', search: '', status: '', quick: '', thisWeek: false, page: 1 });
      render();
    });
    $$('[data-page]', container).forEach((button) => button.addEventListener('click', () => { if (!button.disabled) { state.page = Number(button.dataset.page); render(); } }));
    $$('[data-view]', container).forEach((button) => button.addEventListener('click', async () => {
      try { await openStaffAppointmentDetail(button.dataset.view, api, async () => { ops = await loadOpsData(); render(); }); } catch (error) { toast(error.message, 'error'); }
    }));
    $$('[data-print]', container).forEach((button) => button.addEventListener('click', async () => {
      try {
        const detail = await rpc('get_appointment_detail', { p_appointment_id: button.dataset.print });
        printAppointmentReport(detail, { preparedBy: api.context.displayName });
      } catch (error) { toast(error.message, 'error'); }
    }));

    const patientSelect = createSearchSelect({
      items: ops.patients.map((p) => ({ value: p.patient_id, label: p.full_name, meta: `${p.email || ''} · ${shortId(p.patient_id)}` })),
      name: 'patient_id', label: '', placeholder: 'Search patient name or email…', required: true
    });
    $('#recurring-patient-select', container)?.append(patientSelect);
    $('[data-generate-recurring]', container)?.addEventListener('click', async (event) => {
      const form = $('#recurring-form', container);
      const patientId = patientSelect.getValue();
      if (!patientId || !patientSelect.validate()) { toast('Select a patient for recurring suggestions.', 'error'); return; }
      const data = formData(form);
      const days = data.recurring_days === undefined ? [] : Array.isArray(data.recurring_days) ? data.recurring_days : [data.recurring_days];
      if (!days.length) { toast('Select at least one recurring day.', 'error'); return; }
      if (!data.schedule_verified) { toast('Confirm that you verified the schedule with the patient.', 'error'); return; }
      const horizon = addDays(manilaTodayISO(), 28);
      if (!data.start_date || !data.end_date || data.end_date < data.start_date) { toast('Select a valid start and end date.', 'error'); return; }
      if (data.end_date > horizon) { toast('Recurring requests can be generated at most 4 weeks ahead.', 'error'); return; }
      await withButton(event.currentTarget, async () => {
        const result = await rpc('generate_recurring_appointments', {
          p_patient_id: patientId,
          p_recurring_days: days,
          p_preferred_time: data.preferred_time,
          p_start_date: data.start_date,
          p_end_date: data.end_date
        });
        const generated = Array.isArray(result.generated) ? result.generated.length : 0;
        const skipped = Array.isArray(result.skipped) ? result.skipped.length : 0;
        const superseded = Number(result.superseded || 0);
        toast(`Generated ${generated} Pending recurring request(s); skipped ${skipped}${result.schedule_changed ? `; schedule changed and ${superseded} unconfirmed request(s) withdrawn` : ''}.`, 'success');
        ops = await loadOpsData();
        render();
      }, { label: 'Generating…' });
    });
  }

  render();
  const focusId = api.params.get('appointment_id');
  if (focusId) {
    setTimeout(async () => {
      try { await openStaffAppointmentDetail(focusId, api, async () => { ops = await loadOpsData(); render(); }); } catch (error) { toast(error.message, 'error'); }
    }, 150);
  }
}

async function openMachineModal(machine, api, reload) {
  const isEdit = Boolean(machine?.machine_id);
  const modal = openModal({
    title: isEdit ? 'Edit dialysis machine' : 'Register dialysis machine',
    subtitle: 'Machine records drive capacity. Duplicate codes and unavailable assignments are prevented by database safeguards.',
    content: `<form id="machine-form" novalidate><div class="form-grid">
      ${inputField({ name: 'machine_code', label: 'Machine code', value: machine?.machine_code || '', required: true, placeholder: 'e.g. HD-01' })}
      ${inputField({ name: 'machine_name', label: 'Machine name', value: machine?.machine_name || '', required: true, placeholder: 'e.g. Dialysis Machine 1' })}
      ${selectField({ name: 'machine_status', label: 'Machine status', options: ['Available', 'Occupied', 'Maintenance', 'Offline', 'Unavailable'], value: machine?.machine_status || 'Available', required: true })}
      ${inputField({ name: 'daily_capacity', label: 'Daily capacity', type: 'number', min: '1', value: machine?.daily_capacity ?? 3, required: false })}
      ${isEdit ? textareaField({ name: 'description', label: 'Description', value: machine?.description || '', required: false, rows: 3, className: 'span-2' }) : ''}
      ${isEdit ? textareaField({ name: 'maintenance_remarks', label: 'Maintenance remarks', value: machine?.maintenance_remarks || '', required: false, rows: 3, className: 'span-2' }) : ''}
      ${checkboxField({ name: 'is_active', label: 'Active machine', checked: machine ? Boolean(machine.is_active) : true })}
    </div></form>`,
    actions: [
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: isEdit ? 'Save machine' : 'Register machine', class: 'btn-primary', close: false,
        onClick: async (apiModal) => {
          const form = $('#machine-form', apiModal.body);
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

async function openMachineSlotsModal(machine, api) {
  const client = await getSupabase();
  const today = manilaTodayISO();
  const modal = openModal({
    title: `${machine.machine_code} slots`,
    subtitle: 'Live MACHINE_SLOTS rows for the selected date. Close an unbooked slot to stop new bookings; booked slots must be rescheduled or cancelled first.',
    content: `<div class="form-grid"><div class="form-field"><label for="slot-date">Schedule date</label><input id="slot-date" type="date" value="${today}" /></div></div><div id="slot-list" style="margin-top:1rem"></div>`,
    actions: [{ label: 'Close', class: 'btn-secondary' }]
  });
  async function loadSlots() {
    const date = $('#slot-date', modal.body).value || today;
    const holder = $('#slot-list', modal.body);
    holder.innerHTML = '<div class="state-card state-loading"><span class="spinner"></span><h3>Loading slots…</h3></div>';
    try {
      await rpc('ensure_capacity_slots', { p_start_date: date, p_end_date: date });
      const { data, error } = await client.from('machine_slots').select('*').eq('machine_id', machine.machine_id).eq('schedule_date', date).order('start_time');
      if (error) throw new Error(error.message);
      holder.innerHTML = renderTable({
        columns: [
          { label: 'Time', render: (s) => `${esc(formatTime(s.start_time))} – ${esc(formatTime(s.end_time))}` },
          { label: 'Slot', render: (s) => esc(s.slot_key) },
          { label: 'Status', render: (s) => badge(s.slot_status) },
          { label: 'Appointment', render: (s) => s.appointment_id ? shortId(s.appointment_id) : '—' },
          { label: 'Source', render: (s) => esc(s.capacity_source || 'Generated') },
          { label: 'Schedule', className: 'actions', render: (s) => s.appointment_id ? '<span class="field-hint">Booked</span>'
            : s.slot_status === 'Available' ? `<button type="button" class="btn btn-secondary btn-small" data-set-slot="${esc(s.machine_slot_id)}" data-status="Maintenance">Close</button>`
            : s.slot_status === 'Maintenance' ? `<button type="button" class="btn btn-primary btn-small" data-set-slot="${esc(s.machine_slot_id)}" data-status="Available">Open</button>`
            : '—' }
        ],
        rows: data || [],
        emptyTitle: 'No slots for this date',
        emptyMessage: 'Capacity is generated for configured operating days and active machines.'
      });
      $$('[data-set-slot]', holder).forEach((button) => button.addEventListener('click', async (event) => {
        const status = button.dataset.status;
        try {
          await withButton(event.currentTarget, async () => {
            await rpc('set_machine_slot_status', { p_machine_slot_id: button.dataset.setSlot, p_status: status, p_remarks: null });
          }, { label: 'Saving…' });
          toast(status === 'Maintenance' ? 'Slot closed for new bookings.' : 'Slot opened for booking.', 'success');
          await loadSlots();
        } catch (error) { toast(error.message, 'error'); }
      }));
    } catch (error) {
      holder.innerHTML = `<div class="state-card state-error"><h3>Unable to load slots</h3><p>${esc(error.message)}</p></div>`;
    }
  }
  $('#slot-date', modal.body).addEventListener('change', loadSlots);
  await loadSlots();
  return modal;
}

async function renderMachineManagement(container, api) {
  showLoading(container, 'Loading machines…');
  let machines = await selectOrThrow((await getSupabase()).from('dialysis_machines').select('*').order('machine_code'));
  const state = { search: '', status: '', active: '' };
  function filtered() {
    const needle = state.search.trim().toLowerCase();
    return machines.filter((m) => {
      if (state.status && m.machine_status !== state.status) return false;
      if (state.active && String(m.is_active) !== state.active) return false;
      if (!needle) return true;
      return `${m.machine_code} ${m.machine_name} ${m.machine_status} ${m.description || ''}`.toLowerCase().includes(needle);
    });
  }
  function render() {
    const rows = filtered();
    const tileTone = (m) => !m.is_active || ['Offline', 'Unavailable'].includes(m.machine_status) ? 'is-unavailable' : m.machine_status === 'Maintenance' ? 'is-maintenance' : m.machine_status === 'Occupied' ? 'is-occupied' : '';
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Staff', title: 'Machine Management', subtitle: 'DIALYSIS_MACHINES and MACHINE_SLOTS drive real capacity. Staff assigns machines; patients never do.', actions: `<button type="button" class="btn btn-primary" data-add-machine>Register machine</button>` })}
      <div class="panel-stack">
        ${rows.length ? `<div class="machine-grid">${rows.map((m) => `<article class="machine-tile ${tileTone(m)}"><div><strong>${esc(m.machine_code)}</strong><small>${esc(m.machine_name)}</small></div><div class="machine-meta">${badge(m.machine_status)} ${m.is_active ? badge('Active', 'success') : badge('Inactive', 'neutral')}</div><small>${esc(m.daily_capacity)} slots/day</small><div class="inline-actions"><button type="button" class="btn btn-secondary btn-small" data-view-slots="${esc(m.machine_id)}">Slots</button><button type="button" class="btn btn-ghost btn-small" data-edit-machine="${esc(m.machine_id)}">Edit</button></div></article>`).join('')}</div>` : ''}
        <section class="card">
          <div class="toolbar">
            <div class="form-field"><label for="machine-search">Search</label><input id="machine-search" type="search" value="${esc(state.search)}" placeholder="Code, name, status or description" /></div>
            <div class="form-field"><label for="machine-status">Status</label><select id="machine-status"><option value="">All statuses</option>${['Available', 'Occupied', 'Maintenance', 'Offline', 'Unavailable'].map((s) => `<option value="${s}" ${state.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="form-field"><label for="machine-active">Active</label><select id="machine-active"><option value="">All</option><option value="true" ${state.active === 'true' ? 'selected' : ''}>Active</option><option value="false" ${state.active === 'false' ? 'selected' : ''}>Inactive</option></select></div>
          </div>
          ${renderTable({
            columns: [
              { label: 'Machine', render: (m) => `<strong>${esc(m.machine_code)}</strong><small class="field-hint">${esc(m.machine_name)}</small>` },
              { label: 'Status', render: (m) => `${badge(m.machine_status)} ${m.is_active ? badge('Active', 'success') : badge('Inactive', 'neutral')}` },
              { label: 'Daily capacity', render: (m) => esc(m.daily_capacity) },
              { label: 'Description', render: (m) => esc(m.description || '—') },
              { label: 'Maintenance remarks', render: (m) => esc(m.maintenance_remarks || '—') },
              { label: 'Last service', render: (m) => esc(formatDate(m.last_service_date)) },
              { label: 'Actions', className: 'actions', render: (m) => `<button type="button" class="btn btn-secondary btn-small" data-view-slots="${esc(m.machine_id)}">View slots</button><button type="button" class="btn btn-ghost btn-small" data-edit-machine="${esc(m.machine_id)}">Edit</button>` }
            ],
            rows,
            emptyTitle: 'No machines match',
            emptyMessage: 'Register a machine or adjust filters.'
          })}
        </section>
      </div>`;
    $('#machine-search', container)?.addEventListener('input', (event) => { state.search = event.target.value; keepSearchFocus(container, render); });
    $('#machine-status', container)?.addEventListener('change', (event) => { state.status = event.target.value; render(); });
    $('#machine-active', container)?.addEventListener('change', (event) => { state.active = event.target.value; render(); });
    $('[data-add-machine]', container)?.addEventListener('click', async () => {
      await openMachineModal(null, api, async () => { machines = await selectOrThrow((await getSupabase()).from('dialysis_machines').select('*').order('machine_code')); render(); });
    });
    $$('[data-edit-machine]', container).forEach((button) => button.addEventListener('click', async () => {
      const machine = machines.find((m) => m.machine_id === button.dataset.editMachine);
      if (machine) await openMachineModal(machine, api, async () => { machines = await selectOrThrow((await getSupabase()).from('dialysis_machines').select('*').order('machine_code')); render(); });
    }));
    $$('[data-view-slots]', container).forEach((button) => button.addEventListener('click', async () => {
      const machine = machines.find((m) => m.machine_id === button.dataset.viewSlots);
      if (machine) await openMachineSlotsModal(machine, api);
    }));
  }
  render();
}

async function renderPatientRecord(container, api) {
  showLoading(container, 'Loading patient record workspace…');
  const client = await getSupabase();
  const [patients, medicalRows, documentRows, config] = await Promise.all([
    selectOrThrow(client.from('patients').select('patient_id,user_id,email,full_name,contact_number,account_status,municipality,municipality_source').order('full_name')),
    selectOrThrow(client.from('patient_medical_profiles').select('patient_id,recurring_days,preferred_time')),
    selectOrThrow(client.from('patient_documents').select('patient_id,document_type,verification_status,is_current').eq('is_current', true)),
    rpc('get_system_config')
  ]);
  const state = { patientId: api.params.get('patient_id') || '', tab: ['overview', 'documents', 'sessions'].includes(api.params.get('tab')) ? api.params.get('tab') : 'overview', record: null, listSearch: '', listFilter: 'all' };

  async function loadRecord() {
    if (!state.patientId) { state.record = null; return; }
    state.record = await rpc('get_patient_record', { p_patient_id: state.patientId });
    state.record.appointments = (state.record.appointments || []).filter(isStaffVisibleAppointment);
  }

  function tabs() {
    const labels = { overview: 'Patient details', documents: 'Documents', sessions: 'Dialysis sessions' };
    return `<div class="tabs" role="tablist" aria-label="Patient record categories">
      ${Object.keys(labels).map((tab) => `<button type="button" class="tab-button ${state.tab === tab ? 'active' : ''}" role="tab" data-tab="${tab}">${labels[tab]}</button>`).join('')}
    </div>`;
  }

  function municipalityLabel(p) {
    if (!p.municipality) return 'Not recorded';
    return p.municipality_source === MATCHED_MUNICIPALITY_SOURCE ? `${p.municipality} (matched from address, to confirm)` : p.municipality;
  }

  function municipalityConfirmForm(p) {
    return `<form id="municipality-confirm-form" novalidate style="margin-top:1rem"><div class="form-grid">
      ${selectField({ name: 'municipality', label: 'Confirm or correct municipality', options: MUNICIPALITIES, value: p.municipality || '', required: true })}
    </div><div class="form-actions"><button type="button" class="btn btn-primary" data-confirm-municipality>Confirm municipality</button></div></form>`;
  }

  function overview() {
    const p = state.record.patient || {};
    return `<section class="card"><div class="card-header"><div><h2>Patient profile</h2><p>Authorized staff view of the patient profile.</p></div></div>
      ${renderKeyValue([
        ['Patient ID', shortId(p.patient_id)], ['Full name', p.full_name], ['Email', p.email], ['Account status', p.account_status],
        ['Date of birth', formatDate(p.date_of_birth)], ['Sex', p.sex_other || p.sex], ['Contact', p.contact_number], ['Address', p.address], ['Municipality', municipalityLabel(p)]
      ])}
      ${p.municipality_source === MATCHED_MUNICIPALITY_SOURCE ? municipalityConfirmForm(p) : ''}
    </section>`;
  }

  function documents() {
    const docs = state.record.documents || [];
    return `<div class="panel-stack">
      <section class="card"><div class="card-header"><div><h2>Upload authorized medical file</h2><p>Private authorized-medical-files bucket. Release controls patient visibility.</p></div></div>
        <form id="authorized-file-form" novalidate><div class="form-grid">
          <div class="form-field span-2"><label for="authorized-file">Medical file <span class="required" title="Required">*</span></label><input id="authorized-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required /><small class="field-hint">PDF, JPEG, PNG or WebP; maximum 10 MB.</small><small class="field-error" aria-live="polite"></small></div>
          ${checkboxField({ name: 'is_released', label: 'Release to patient now', checked: false })}
          ${textareaField({ name: 'remarks', label: 'Remarks', required: false, rows: 2 })}
        </div><div class="form-actions"><button type="button" class="btn btn-primary" data-upload-authorized>Upload authorized file</button></div></form>
      </section>
      <section class="card"><div class="card-header"><div><h2>Documents</h2><p>Verification, release and signed private access.</p></div></div>
        ${renderTable({
          columns: [
            { label: 'Category', render: (d) => esc(prettyDocumentType(d.document_type)) },
            { label: 'File', render: (d) => esc(d.file_name) },
            { label: 'Status', render: (d) => renderDocumentStatus(d) },
            { label: 'Released', render: (d) => badge(d.is_released_to_patient ? 'Released' : 'Not released') },
            { label: 'Reviewer', render: (d) => esc(d.reviewer_name || '—') },
            { label: 'Actions', className: 'actions', render: (d) => `<button type="button" class="btn btn-secondary btn-small" data-doc-preview="${esc(d.document_id)}">Preview</button><button type="button" class="btn btn-ghost btn-small" data-doc-download="${esc(d.document_id)}">Download</button><button type="button" class="btn btn-ghost btn-small" data-doc-verify="${esc(d.document_id)}">Verify</button><button type="button" class="btn btn-ghost btn-small" data-doc-release="${esc(d.document_id)}">${d.is_released_to_patient ? 'Hide' : 'Release'}</button>` }
          ],
          rows: docs,
          emptyTitle: 'No documents for this patient',
          emptyMessage: 'Patient-submitted and authorized medical files will appear here.'
        })}
      </section>
    </div>`;
  }

  function sessions() {
    const rows = state.record.sessions || [];
    return `<section class="card"><div class="card-header"><div><h2>Dialysis sessions</h2><p>Official treatment records. Release controls patient visibility.</p></div></div>
      ${renderTable({
        columns: [
          { label: 'Treatment date', render: (s) => esc(formatDate(s.treatment_date, true)) },
          { label: 'Machine', render: (s) => esc(s.machine_code || '—') },
          { label: 'Time', render: (s) => `${esc(formatTime(s.actual_start_time))} – ${esc(formatTime(s.actual_end_time))}` },
          { label: 'Pre / Post weight', render: (s) => `${esc(s.pre_dialysis_weight ?? '—')} kg / ${esc(s.post_dialysis_weight ?? '—')} kg` },
          { label: 'Status', render: (s) => badge(s.session_status) },
          { label: 'Released', render: (s) => badge(s.is_released_to_patient ? 'Released' : 'Not released') },
          { label: 'Recorded by', render: (s) => esc(s.recorded_by_name || '—') },
          { label: 'Actions', className: 'actions', render: (s) => `<button type="button" class="btn btn-secondary btn-small" data-session-release="${esc(s.session_id)}">${s.is_released_to_patient ? 'Hide' : 'Release'}</button>` }
        ],
        rows,
        emptyTitle: 'No dialysis sessions recorded',
        emptyMessage: 'Record a session from a confirmed appointment.'
      })}
    </section>`;
  }

  function patientRows() {
    const requiredDocs = Array.isArray(config.required_document_types) ? config.required_document_types : [];
    return patients.map((p) => {
      const medical = medicalRows.find((m) => m.patient_id === p.patient_id) || {};
      const verified = requiredDocs.filter((type) => documentRows.some((d) => d.patient_id === p.patient_id && d.document_type === type && d.verification_status === 'Verified')).length;
      let key = 'active';
      if (p.account_status !== 'Active') key = 'inactive';
      else if (verified < requiredDocs.length || p.municipality_source === MATCHED_MUNICIPALITY_SOURCE) key = 'review';
      return { p, medical, verified, required: requiredDocs.length, key };
    });
  }

  function shiftLabel(slotId) {
    if (!slotId) return '—';
    const slot = configTimeSlots(config).find((s) => s.id === slotId);
    return slot ? (slot.label || slot.id) : slotId;
  }

  let recordModal = null;

  function recordBody() {
    const p = state.record?.patient || {};
    const m = state.record?.medical_profile || {};
    const appts = [...(state.record?.appointments || [])].sort((a, b) => String(b.requested_date || '').localeCompare(String(a.requested_date || '')) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
    return `<div class="panel-stack pr-popup">
      ${overview()}
      <section class="card">
        <div class="card-header"><div><h2>Medical profile</h2><p>Baseline weight is separate from session weights.</p></div></div>
        ${renderKeyValue([['Diagnosis', m.diagnosis], ['Blood type', m.blood_type], ['Baseline weight', m.weight ? `${m.weight} kg` : null]])}
      </section>
      <section class="card">
        <div class="card-header"><div><h2>Recent dialysis sessions</h2><p>Appointments of this patient, newest first.</p></div></div>
        ${renderTable({
          columns: [
            { label: 'Ref', render: (a) => `<strong>${esc(shortId(a.appointment_id))}</strong>` },
            { label: 'Date', render: (a) => esc(formatDate(a.confirmed_date || a.requested_date, true)) },
            { label: 'Time', render: (a) => (a.confirmed_start_time ? `${esc(formatTime(a.confirmed_start_time))} – ${esc(formatTime(a.confirmed_end_time))}` : esc(slotDisplay(config, a.requested_time))) },
            { label: 'Status', render: (a) => appointmentBadges(a) },
            { label: 'Attendance', render: (a) => esc(attendanceLabel(a.attendance_flag)) },
            { label: 'Assigned machine', render: (a) => esc(a.machine_code || 'Staff assignment pending') },
            { label: 'Open', className: 'actions', render: (a) => `<button type="button" class="btn btn-secondary btn-small" data-open-appt="${esc(a.appointment_id)}">Open</button>` }
          ],
          rows: appts,
          emptyTitle: 'No appointments for this patient',
          emptyMessage: 'Appointment requests will appear here.'
        })}
      </section>
      <div class="pr-record-actions"><a href="#" class="pr-back" data-record-back>Back to all patients</a><button type="button" class="btn btn-primary" data-record-print>Print / PDF</button></div>
    </div>`;
  }

  async function refreshRecord() {
    await loadRecord();
    if (!recordModal) return;
    recordModal.setContent(recordBody());
    bindRecord(recordModal.body);
  }

  function redrawRecord() {
    if (!recordModal) return;
    recordModal.setContent(recordBody());
    bindRecord(recordModal.body);
  }

  function closeRecord() {
    recordModal = null;
    state.patientId = ''; state.record = null; state.tab = 'overview';
    api.setParams({ patient_id: null, tab: null }, { rerender: false });
  }

  async function openRecord(patientId, tab = 'overview') {
    state.patientId = patientId;
    state.tab = tab;
    try {
      await loadRecord();
    } catch (error) {
      state.patientId = ''; state.record = null;
      api.setParams({ patient_id: null, tab: null }, { rerender: false });
      toast(error.message, 'error');
      return;
    }
    api.setParams({ patient_id: state.patientId, tab: state.tab }, { rerender: false });
    const name = state.record?.patient?.full_name || 'Patient record';
    recordModal = openModal({
      title: name,
      subtitle: 'Patient record',
      size: 'large',
      content: recordBody(),
      onClose: closeRecord,
      actions: []
    });
    recordModal.dialog.classList.add('pr-popup-dialog', 'staff-appointment-review', 'ad-modal', 'staff-summary-modal');
    const currentModal = recordModal;
    const head = document.createElement('div');
    head.className = 'ad-head';
    head.innerHTML = `<div class="ad-head-top"><div><p class="ad-kicker">Patient record · ID ${esc(shortId(state.record?.patient?.patient_id))}</p><h2 class="ad-title">${esc(name)}</h2><p class="ad-sub">Patient profile and recent dialysis sessions</p></div><div class="ad-head-right"><button type="button" class="ad-close" aria-label="Close patient record">×</button></div></div>`;
    head.querySelector('.ad-close').addEventListener('click', () => currentModal.close());
    currentModal.dialog.insertBefore(head, currentModal.dialog.querySelector('.modal-header'));
    bindRecord(currentModal.body);
  }

  function drawList() {
    const all = patientRows();
    const needle = state.listSearch.trim().toLowerCase();
    const labels = { active: 'Active', review: 'Needs review', inactive: 'Inactive' };
    const counts = { all: all.length, active: 0, review: 0, inactive: 0 };
    all.forEach((r) => { counts[r.key] += 1; });
    const rows = all.filter((r) => (state.listFilter === 'all' || r.key === state.listFilter)
      && (!needle || `${r.p.full_name || ''} ${r.p.email || ''} ${r.p.patient_id}`.toLowerCase().includes(needle)));
    const pills = [['all', 'All patients'], ['active', 'Active'], ['review', 'Needs review'], ['inactive', 'Inactive']];
    $('#pr-pills', container).innerHTML = pills.map(([key, label]) => `<button type="button" class="appt-pill ${state.listFilter === key ? 'is-active' : ''}" data-pr-filter="${key}" aria-pressed="${state.listFilter === key}">${esc(label)} · ${counts[key]}</button>`).join('');
    $('#pr-table', container).innerHTML = renderTable({
      columns: [
        { label: 'Patient', render: (r) => { const initials = String(r.p.full_name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase(); return `<span class="pr-patient"><span class="pr-avatar" aria-hidden="true">${esc(initials)}</span><span><strong>${esc(r.p.full_name || '—')}</strong><small class="field-hint">ID ${esc(shortId(r.p.patient_id))}</small></span></span>`; } },
        { label: 'Recurring days', render: (r) => (Array.isArray(r.medical.recurring_days) && r.medical.recurring_days.length ? esc(r.medical.recurring_days.map((d) => d.slice(0, 3)).join(', ')) : '—') },
        { label: 'Shift', render: (r) => esc(shiftLabel(r.medical.preferred_time)) },
        { label: 'Documents', render: (r) => `${r.verified} of ${r.required} verified` },
        { label: 'Status', render: (r) => badge(labels[r.key], r.key === 'active' ? 'success' : r.key === 'review' ? 'warning' : 'neutral') },
        { label: 'Record', className: 'actions', render: (r) => `<button type="button" class="btn btn-primary btn-small" data-pr-open="${esc(r.p.patient_id)}">Open</button>` }
      ],
      rows,
      emptyTitle: 'No patients match',
      emptyMessage: 'Adjust the search or filter.'
    });
    $('#pr-footer', container).textContent = `Showing ${rows.length} patient${rows.length === 1 ? '' : 's'}. Open a record to update the profile, verify documents and review appointments and sessions.`;

    $$('[data-pr-filter]', container).forEach((button) => button.addEventListener('click', () => { state.listFilter = button.dataset.prFilter; drawList(); }));
    $$('[data-pr-open]', container).forEach((button) => button.addEventListener('click', () => openRecord(button.dataset.prOpen)));
  }

  async function render() {
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow: 'Staff', title: 'Patient Records', subtitle: 'Search a patient, then review medical information, documents, appointments and sessions.' })}
      <div class="panel-stack">
        <section class="card">
          <div class="card-header"><div><h2>Find a patient</h2></div></div>
          <div class="pr-search-row"><input id="pr-search" class="appt-search" type="search" aria-label="Search patients" placeholder="Search by patient name, email or ID" value="${esc(state.listSearch)}" /></div>
          <div id="pr-pills" class="appt-pills"></div>
        </section>
        <section class="card">
          <div id="pr-table"></div>
          <div class="appt-footer"><span id="pr-footer"></span></div>
        </section>
      </div>`;

    $('#pr-search', container)?.addEventListener('input', (event) => { state.listSearch = event.target.value; keepSearchFocus(container, drawList); });
    drawList();
  }

  function bindRecord(root) {
    const patient = patients.find((p) => p.patient_id === state.patientId);
    $('[data-record-back]', root)?.addEventListener('click', (event) => { event.preventDefault(); recordModal?.close(); });
    $('[data-record-print]', root)?.addEventListener('click', () => printPatientRecordReport(state.record, { preparedBy: api.context.displayName, config }));
    $$('[data-open-appt]', root).forEach((button) => button.addEventListener('click', async () => {
      try { await openStaffAppointmentDetail(button.dataset.openAppt, api, refreshRecord); } catch (error) { toast(error.message, 'error'); }
    }));
    $$('[data-tab]', root).forEach((button) => button.addEventListener('click', async () => { state.tab = button.dataset.tab; api.setParams({ patient_id: state.patientId || null, tab: state.tab }, { rerender: false }); redrawRecord(); }));
    $('[data-confirm-municipality]', root)?.addEventListener('click', async (event) => {
      const value = formData($('#municipality-confirm-form', root)).municipality;
      if (!value) { toast('Select a municipality.', 'error'); return; }
      try {
        await withButton(event.currentTarget, async () => {
          await rpc('confirm_patient_municipality', { p_patient_id: state.patientId, p_municipality: value });
        }, { label: 'Saving…' });
        toast('Municipality confirmed.', 'success');
        await refreshRecord();
      } catch (error) { toast(error.message, 'error'); }
    });

    if (state.record) {
      $$('[data-doc-preview]', root).forEach((button) => button.addEventListener('click', async () => {
        const doc = (state.record.documents || []).find((d) => d.document_id === button.dataset.docPreview);
        if (doc) await openDocument(doc, 'preview');
      }));
      $$('[data-doc-download]', root).forEach((button) => button.addEventListener('click', async () => {
        const doc = (state.record.documents || []).find((d) => d.document_id === button.dataset.docDownload);
        if (doc) await openDocument(doc, 'download');
      }));
      $$('[data-doc-verify]', root).forEach((button) => button.addEventListener('click', async () => {
        const doc = (state.record.documents || []).find((d) => d.document_id === button.dataset.docVerify);
        if (doc) await openVerifyDocumentModal(doc, api, refreshRecord);
      }));
      $$('[data-doc-release]', root).forEach((button) => button.addEventListener('click', async () => {
        const doc = (state.record.documents || []).find((d) => d.document_id === button.dataset.docRelease);
        if (!doc) return;
        const next = !doc.is_released_to_patient;
        const result = await confirmDialog({ title: next ? 'Release document?' : 'Hide document?', message: next ? 'Release this document to the patient in My Records?' : 'Hide this document from the patient? The clinic record remains preserved.', confirmLabel: next ? 'Release' : 'Hide', danger: !next });
        if (!result) return;
        try {
          await rpc('set_document_release', { p_document_id: doc.document_id, p_release: next });
          toast('Document release updated.', 'success');
          await refreshRecord();
        } catch (error) { toast(error.message, 'error'); }
      }));
      $('[data-upload-authorized]', root)?.addEventListener('click', async (event) => {
        const form = $('#authorized-file-form', root);
        const file = $('#authorized-file', root)?.files?.[0];
        if (!file) { toast('Choose a medical file first.', 'error'); return; }
        const data = formData(form);
        await withButton(event.currentTarget, async () => {
          await uploadAuthorizedMedicalFile({ patient, file, isReleased: Boolean(data.is_released), remarks: String(data.remarks || '').trim() || null });
          toast('Authorized medical file uploaded.', 'success');
          await refreshRecord();
        }, { label: 'Uploading…' });
      });
      $$('[data-view]', root).forEach((button) => button.addEventListener('click', async () => {
        try { await openStaffAppointmentDetail(button.dataset.view, api, refreshRecord); } catch (error) { toast(error.message, 'error'); }
      }));
      $$('[data-print]', root).forEach((button) => button.addEventListener('click', async () => {
        try {
          const detail = await rpc('get_appointment_detail', { p_appointment_id: button.dataset.print });
          printAppointmentReport(detail, { preparedBy: api.context.displayName });
        } catch (error) { toast(error.message, 'error'); }
      }));
      $$('[data-record-session]', root).forEach((button) => button.addEventListener('click', async () => {
        const appointment = (state.record.appointments || []).find((a) => a.appointment_id === button.dataset.recordSession);
        if (appointment) await openRecordSessionModal(appointment, api, refreshRecord);
      }));
      $$('[data-session-release]', root).forEach((button) => button.addEventListener('click', async () => {
        const session = (state.record.sessions || []).find((s) => s.session_id === button.dataset.sessionRelease);
        if (!session) return;
        const next = !session.is_released_to_patient;
        const result = await confirmDialog({ title: next ? 'Release session?' : 'Hide session?', message: next ? 'Release this official dialysis session to the patient?' : 'Hide this session from the patient? The official record remains unchanged.', confirmLabel: next ? 'Release' : 'Hide', danger: !next });
        if (!result) return;
        try {
          await rpc('set_session_release', { p_session_id: session.session_id, p_release: next });
          toast('Session release updated.', 'success');
          await refreshRecord();
        } catch (error) { toast(error.message, 'error'); }
      }));
    }
  }

  await render();
  if (state.patientId) await openRecord(state.patientId, state.tab);
}

async function init() {
  const context = await guardRole('staff');
  if (!context.staffId) throw new Error('No active staff record was found for this account.');
  await setupPanel({
    role: 'staff',
    context,
    sidebar: SIDEBAR,
    defaultSection: 'dashboard',
    chatbot: false,
    sections: {
      dashboard: { render: renderDashboard },
      'appointment-management': { render: renderAppointmentManagement },
      'machine-management': { render: renderMachineManagement },
      'patient-record': { render: renderPatientRecord }
    }
  });
}

init().catch((error) => {
  const app = $('#app');
  if (app) app.innerHTML = `<div class="state-card state-error" style="margin:2rem"><span class="state-icon">!</span><h3>Unable to open Staff</h3><p>${esc(error.message)}</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Go to Log In</a></div>`;
  console.error(error);
});
