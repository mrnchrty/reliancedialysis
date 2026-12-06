import { skipBookingDocumentStep } from '../core/booking-steps.js';
// Patient — Dashboard, Book Appointment wizard/tracker and My Records.
// All data is read from authorized Supabase records; no sample patient data is used.
import {
  $, $$, esc, formatDate, formatDateTime, formatTime, formatBytes, shortId, badge,
  manilaTodayISO, addDays, parseISODate, selectField, inputField, textareaField, formData
} from '../core/dom.js';
import { getSupabase, rpc } from '../core/supabase.js';
import { guardRole, loadRoleContext } from '../core/auth.js';
import { setupPanel } from '../core/layout.js';
import { renderProfileCompletion, slotDisplay, prettyDocumentType, configTimeSlots } from '../core/forms.js';
import {
  loadAvailabilityForMonth, availabilityByDate, renderAvailabilityCalendar,
  renderTimeSlotPicker, monthDate
} from '../core/calendar.js';
import { uploadPatientDocument, openDocument, documentReadiness, renderDocumentStatus, documentMeta, validateUpload, PATIENT_MAX_FILE_SIZE } from '../core/documents.js';
import {
  toast, openModal, renderTable, renderKeyValue, renderTimeline,
  rawHtml, renderSectionHeader, renderStatCard, validateForm, setFormMessage, withButton, showLoading
} from '../core/ui.js';
import { printPatientAppointmentCard } from '../core/reports.js';
import { patientMedicalComplete, openRequiredMedicalProfile } from '../core/profile.js';

const ONBOARDING_KEY = 'reliance-onboarding';

const SIDEBAR = [
  { id: 'dashboard', label: 'Dashboard', icon: '▦' },
  { id: 'book-appointment', label: 'Book Appointment', icon: '▤' },
  { id: 'my-records', label: 'My Records', icon: '▧' }
];

async function selectOrThrow(builder) {
  const { data, error } = await builder;
  if (error) throw new Error(error.message);
  return data || [];
}

async function loadPatientData(context) {
  const client = await getSupabase();
  const [patientResult, medicalResult, config, appointments, documents, sessions, machines] = await Promise.all([
    client.from('patients').select('*').eq('patient_id', context.patientId).single(),
    client.from('patient_medical_profiles').select('*').eq('patient_id', context.patientId).maybeSingle(),
    rpc('get_system_config'),
    selectOrThrow(client.from('appointments').select('*').eq('patient_id', context.patientId).order('created_at', { ascending: false })),
    selectOrThrow(client.from('patient_documents').select('*').eq('patient_id', context.patientId).order('uploaded_at', { ascending: false })),
    selectOrThrow(client.from('dialysis_sessions').select('*').eq('patient_id', context.patientId).eq('is_released_to_patient', true).order('treatment_date', { ascending: false })),
    selectOrThrow(client.from('dialysis_machines').select('machine_id,machine_code,machine_name').order('machine_code'))
  ]);
  if (patientResult.error) throw new Error(patientResult.error.message);
  if (medicalResult.error) throw new Error(medicalResult.error.message);
  return {
    patient: patientResult.data,
    medical: medicalResult.data || {},
    config,
    appointments,
    documents,
    sessions,
    machinesById: new Map(machines.map((m) => [m.machine_id, m]))
  };
}

function appointmentStatusBadges(appt) {
  const parts = [appt.is_cancelled ? badge('Cancelled', 'danger') : badge(appt.appointment_status)];
  if (!appt.is_cancelled && appt.cancellation_request?.status === 'Pending') parts.push(badge('Cancellation pending', 'warning'));
  if (appt.reschedule_requested) parts.push(badge('Reschedule pending', 'warning'));
  if (appt.correction_request && Object.keys(appt.correction_request || {}).length) parts.push(badge('Document correction', 'warning'));
  return parts.join(' ');
}

// My appointments: list buckets, date block, status note, and the row actions menu.
// Unconfirmed requests can change date directly; confirmed appointments need a staff-reviewed reschedule.
function isUnconfirmed(a) {
  return !a.is_cancelled && ['Pending', 'Under Review'].includes(a.appointment_status);
}

function apptBucket(a) {
  if (a.is_cancelled) return 'cancelled';
  const day = String(a.confirmed_date || a.requested_date || '');
  if (a.appointment_status === 'Rejected' || day < manilaTodayISO()) return 'past';
  return 'upcoming';
}

function apptNote(a) {
  if (a.is_cancelled) return 'Cancellation processed';
  if (a.cancellation_request?.status === 'Pending') return 'Cancellation request awaiting staff review';
  const notes = { Pending: 'Awaiting clinic confirmation', 'Under Review': 'Documents under review', Confirmed: 'Confirmed by clinic', Rejected: 'Not approved' };
  return notes[a.appointment_status] || '';
}

function apptDateBlock(a) {
  const iso = String(a.confirmed_date || a.requested_date || '');
  const d = parseISODate(iso);
  if (!d) return '—';
  const mon = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' }).format(d).toUpperCase();
  const long = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' }).format(d);
  return `<div class="ap-date"><span class="ap-cal"><small>${esc(mon)}</small><strong>${d.getUTCDate()}</strong></span><div><strong>${esc(long)}</strong><small>Ref #${esc(shortId(a.appointment_id))}</small></div></div>`;
}

function apptTimeCell(a, config) {
  const confirmed = Boolean(a.confirmed_date && a.confirmed_start_time);
  const range = confirmed
    ? `${formatTime(a.confirmed_start_time)} – ${formatTime(a.confirmed_end_time)}`
    : slotDisplay(config, a.requested_time);
  return `<strong>${esc(range)}</strong><small class="ap-note">${confirmed ? 'Confirmed time' : 'Preferred time'}</small>`;
}

let apptMenuBound = false;
function bindApptMenus() {
  if (apptMenuBound) return;
  apptMenuBound = true;
  document.addEventListener('click', (event) => {
    document.querySelectorAll('details.ap-menu[open]').forEach((menu) => { if (!menu.contains(event.target)) menu.open = false; });
  });
}

function isCancelledAppointment(a) {
  return Boolean(a?.is_cancelled) || ['cancelled', 'canceled'].includes(String(a?.appointment_status || '').toLowerCase());
}

function appointmentTable(appointments, { showActions = true } = {}) {
  return renderTable({
    columns: [
      { label: 'Appointment', render: (a) => `<strong>${esc(shortId(a.appointment_id))}</strong><small class="field-hint">${esc(formatDateTime(a.created_at))}</small>` },
      { label: 'Requested', render: (a) => `${esc(formatDate(a.requested_date, true))}<small class="field-hint">${esc(slotDisplay({}, a.requested_time))}</small>` },
      { label: 'Confirmed', render: (a) => a.confirmed_date ? `${esc(formatDate(a.confirmed_date, true))}<small class="field-hint">${esc(formatTime(a.confirmed_start_time))} – ${esc(formatTime(a.confirmed_end_time))}</small>` : 'Not yet confirmed' },
      { label: 'Status', render: (a) => appointmentStatusBadges(a) },
      ...(showActions ? [{ label: 'Actions', className: 'actions', render: (a) => `
        <button type="button" class="btn btn-secondary btn-small" data-view="${esc(a.appointment_id)}">View</button>
        ${!isCancelledAppointment(a) ? `<button type="button" class="btn btn-ghost btn-small" data-print="${esc(a.appointment_id)}">Print</button>` : ''}
        ${!a.is_cancelled && a.appointment_status !== 'Rejected' ? `<button type="button" class="btn btn-ghost btn-small" ${isUnconfirmed(a) ? `data-change="${esc(a.appointment_id)}">Change date` : `data-reschedule="${esc(a.appointment_id)}">Reschedule`}</button><button type="button" class="btn btn-ghost btn-small" data-cancel="${esc(a.appointment_id)}">Cancel</button>` : ''}
      ` }] : [])
    ],
    rows: appointments,
    emptyTitle: 'No appointment requests yet',
    emptyMessage: 'Submit a new request through the booking wizard. Staff confirmation and machine assignment will appear here.'
  });
}

// View details dialog: progress steps, status history, and the card helpers used by openAppointmentDetail.
const AD_STEPS = ['Submitted', 'Under review', 'Confirmed', 'Session'];

// done = completed steps; current = step in progress (-1 when none).
function adProgress(a) {
  if (a.appointment_status === 'Rejected' || a.is_cancelled) return { done: 2, current: -1 };
  if (a.appointment_status === 'Confirmed') {
    return ['Attended', 'No-Show'].includes(a.attendance_flag) ? { done: 4, current: -1 } : { done: 2, current: 2 };
  }
  return { done: 1, current: 1 };
}

function adStepsHtml(a) {
  const { done, current } = adProgress(a);
  return AD_STEPS.map((label, i) => {
    const cls = i < done ? 'is-done' : i === current ? 'is-current' : '';
    return `<li class="ad-step ${cls}"><span class="ad-step-dot" aria-hidden="true">${i < done ? '✓' : ''}</span><span>${esc(label)}</span></li>`;
  }).join('');
}

function adTimestamp(value) {
  if (!value) return 'Timestamp not recorded';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

// Keep the stored audit event intact while speaking directly to the patient.
function patientHistoryText(value) {
  if (/^(appointment )?cancell?ed by patient$/i.test(String(value || '').trim()) || /^patient cancell?ed the appointment\.?$/i.test(String(value || '').trim())) return 'You cancelled this request.';
  return value || '';
}

function adHistoryHtml(entries = []) {
  if (!entries.length) return '<p class="ad-muted">No status changes recorded yet.</p>';
  const ordered = [...entries].sort((x, y) => new Date(y.timestamp || 0) - new Date(x.timestamp || 0));
  return `<ol class="ad-timeline">${ordered.map((entry, i) => `<li>
    <span class="ad-tl-dot${i === 0 ? ' is-current' : ''}" aria-hidden="true"></span>
    <div class="ad-tl-body">
      <div class="ad-tl-title"><strong>${esc(patientHistoryText(entry.status || entry.event_type || 'Update'))}</strong>${i === 0 ? '<span class="ad-tag">Current</span>' : ''}</div>
      <p class="ad-muted">${esc([entry.event_type && entry.event_type !== entry.status ? patientHistoryText(entry.event_type) : '', adTimestamp(entry.timestamp)].filter(Boolean).join(' · '))}</p>
      ${entry.remarks ? `<p class="ad-muted">${esc(patientHistoryText(entry.remarks))}</p>` : ''}
    </div>
  </li>`).join('')}</ol>`;
}

function adInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  const initials = (parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  return initials.toUpperCase() || '—';
}

function adKv(label, value) {
  return `<div><small>${esc(label)}</small><span>${esc(value || 'Not recorded')}</span></div>`;
}

async function openAppointmentDetail(appointmentId, api) {
  const detail = await rpc('get_appointment_detail', { p_appointment_id: appointmentId });
  const a = detail.appointment || {};
  const p = detail.patient || {};
  const m = detail.medical_profile || {};
  const machine = detail.machine || {};
  const config = detail.config || {};
  const correction = a.correction_request || {};
  const reschedule = a.reschedule_request || {};
  const cancellation = a.cancellation_request || {};
  const isConfirmed = Boolean(a.confirmed_date && a.confirmed_start_time);
  const shiftText = isConfirmed ? `${formatTime(a.confirmed_start_time)} – ${formatTime(a.confirmed_end_time)}` : slotDisplay(config, a.requested_time);
  const headDate = formatDate(isConfirmed ? a.confirmed_date : a.requested_date, true);
  const headSub = isConfirmed ? `Confirmed time ${shiftText}` : `Preferred time ${shiftText}`;
  const machineText = machine.machine_code || a.machine_snapshot?.machine_code || (isConfirmed ? 'Staff assignment pending' : 'Assigned after confirmation');
  const content = `
    <div class="ad-stack">
    ${a.is_cancelled ? '<div class="notice notice-danger">This appointment has a processed cancellation. The original request and status history are preserved.</div>' : ''}
    ${a.reschedule_requested ? `<div class="notice notice-warning">Reschedule request pending staff review: ${esc(reschedule.new_date || '')} · ${esc(slotDisplay(config, reschedule.new_time || ''))}${reschedule.reason ? ` · ${esc(reschedule.reason)}` : ''}</div>` : ''}
    ${correction?.document_type ? `<div class="correction-banner">Document correction requested for <strong>${esc(prettyDocumentType(correction.document_type))}</strong>. The appointment remains Under Review while you upload a corrected copy.</div>` : ''}
      <section class="ad-card">
        <h3 class="ad-card-title">Patient</h3>
        <div class="ad-person"><span class="ad-avatar" aria-hidden="true">${esc(adInitials(p.full_name))}</span><div><strong>${esc(p.full_name || '—')}</strong><span class="ad-muted">${esc([p.sex, 'Patient'].filter(Boolean).join(' · '))}</span></div></div>
        <div class="ad-kv">${adKv('Email', p.email)}${adKv('Contact', p.contact_number)}${adKv('Date of birth', p.date_of_birth ? formatDate(p.date_of_birth) : '')}${adKv('Address', p.address)}</div>
      </section>
      <section class="ad-card">
        <h3 class="ad-card-title">Medical record</h3>
        <div class="ad-tiles">
          <div class="ad-tile"><small>Blood type</small><strong>${esc(m.blood_type || 'Not recorded')}</strong></div>
          <div class="ad-tile"><small>Baseline weight</small><strong>${esc(m.weight ? `${m.weight} kg` : 'Not recorded')}</strong></div>
        </div>
        <div class="ad-diag"><small>Diagnosis</small><strong>${esc(m.diagnosis || 'Not recorded')}</strong></div>
        <p class="ad-note">Baseline weight is separate from session weights.</p>
      </section>
      <section class="ad-card">
        <h3 class="ad-card-title">Schedule</h3>
        <div class="ad-sched">
          <div class="ad-box"><small>Requested</small><strong>${esc(formatDate(a.requested_date, true))}</strong><span>${esc(slotDisplay(config, a.requested_time))}</span></div>
          ${isConfirmed
            ? `<div class="ad-box"><small>Confirmed</small><strong>${esc(formatDate(a.confirmed_date, true))}</strong><span>${esc(shiftText)}</span></div>`
            : '<div class="ad-box is-pending"><small>Confirmed</small><strong>Awaiting confirmation</strong><span>Date and time not yet set</span></div>'}
        </div>
        <dl class="ad-facts">
          <div><dt>Assigned machine</dt><dd>${esc(machineText)}</dd></div>
          <div><dt>Attendance</dt><dd>${esc(a.attendance_flag || 'Scheduled')}</dd></div>
          <div class="ad-full"><dt>Staff remarks</dt><dd>${esc(a.staff_remarks || 'None recorded')}</dd></div>
          ${a.recurrence_group_id ? `<div class="ad-full"><dt>Recurrence group</dt><dd>${esc(shortId(a.recurrence_group_id))}</dd></div>` : ''}
          ${reschedule?.status ? `<div><dt>Reschedule request</dt><dd>${esc(reschedule.status)}</dd></div>` : ''}
          ${cancellation?.status ? `<div><dt>Cancellation request</dt><dd>${esc(cancellation.status)}</dd></div>` : ''}
        </dl>
      </section>
      <section class="ad-card">
        <h3 class="ad-card-title">Status history</h3>
        ${adHistoryHtml(a.status_history || [])}
      </section>
        <section class="ad-card"><h3 class="ad-card-title">Submitted documents</h3><p class="ad-muted">Staff review submitted documents when considering the appointment.</p>${renderTable({
          columns: [
            { label: 'Category', render: (d) => esc(prettyDocumentType(d.document_type)) },
            { label: 'File', render: (d) => esc(d.file_name) },
            { label: 'Verification', render: (d) => renderDocumentStatus(d) },
            { label: 'Actions', render: (d) => `<button type="button" class="btn btn-secondary btn-small" data-doc-preview="${esc(d.document_id)}">Preview</button> <button type="button" class="btn btn-ghost btn-small" data-doc-download="${esc(d.document_id)}">Download</button>${canReplaceDocument(d) ? ` <button type="button" class="btn btn-primary btn-small" data-doc-replace="${esc(d.document_id)}">Replace</button>` : ''}` }
          ],
          rows: detail.documents || [],
          emptyTitle: 'No documents returned',
          emptyMessage: 'No current documents were returned for this authorized appointment record.'
        })}</section>
    </div>`;
  const modal = openModal({
    title: `Appointment ${shortId(a.appointment_id)}`,
    subtitle: 'Authorized appointment record',
    size: 'large',
    content,
    actions: [
      { label: 'Close', class: 'btn-secondary' },
      ...(!isCancelledAppointment(a) ? [{
        label: 'Print / PDF', class: 'btn-secondary', close: false,
        onClick: async () => {
          const latest = await rpc('get_appointment_detail', { p_appointment_id: a.appointment_id });
          if (isCancelledAppointment(latest?.appointment)) { toast('This appointment has been cancelled and cannot be printed.', 'error'); return false; }
          printPatientAppointmentCard(latest); return false;
        }
      }] : []),
      ...(!a.is_cancelled && a.appointment_status !== 'Rejected' ? [
        {
          label: isUnconfirmed(a) ? 'Change date' : 'Request reschedule', class: 'btn-secondary', close: false,
          onClick: async (apiModal) => { apiModal.close(); await openRescheduleModal(a, api, { mode: isUnconfirmed(a) ? 'change' : 'reschedule' }); return false; }
        },
        {
          label: 'Cancel appointment', class: 'btn-danger', close: false,
          onClick: async (apiModal) => { apiModal.close(); await requestCancellation(a, api); return false; }
        }
      ] : [])
    ]
  });
  modal.dialog.classList.add('ad-modal');
  const head = document.createElement('div');
  head.className = 'ad-head';
  head.innerHTML = `
    <div class="ad-head-top">
      <div>
        <p class="ad-kicker">Appointment · Ref ${esc(shortId(a.appointment_id))}</p>
        <h2 class="ad-title">${esc(headDate)}</h2>
        <p class="ad-sub">${esc(headSub)}</p>
      </div>
      <div class="ad-head-right">
        ${a.is_cancelled ? badge('Cancelled', 'danger') : badge(a.appointment_status)}
        <button type="button" class="ad-close" aria-label="Close dialog">×</button>
      </div>
    </div>
    <ol class="ad-steps">${adStepsHtml(a)}</ol>`;
  head.querySelector('.ad-close').addEventListener('click', () => modal.close());
  modal.dialog.insertBefore(head, modal.dialog.querySelector('.modal-header'));
  $$('[data-doc-preview]', modal.body).forEach((button) => button.addEventListener('click', async () => {
    const doc = (detail.documents || []).find((d) => d.document_id === button.dataset.docPreview);
    if (doc) await openDocument(doc, 'preview');
  }));
  $$('[data-doc-download]', modal.body).forEach((button) => button.addEventListener('click', async () => {
    const doc = (detail.documents || []).find((d) => d.document_id === button.dataset.docDownload);
    if (doc) await openDocument(doc, 'download');
  }));
  $$('[data-doc-replace]', modal.body).forEach((button) => button.addEventListener('click', () => {
    const doc = (detail.documents || []).find((d) => d.document_id === button.dataset.docReplace);
    if (doc) pickReplacementFile(doc, appointmentId, api, modal);
  }));
  return modal;
}

// Pending and rejected documents can be replaced. Verified documents can only be replaced after staff requests an update.
function canReplaceDocument(doc) {
  if (!doc || doc.is_current === false) return false;
  return doc.verification_status !== 'Verified' || Boolean(doc.correction_requested) || Boolean(doc.is_outdated);
}

function pickReplacementFile(doc, appointmentId, api, modal) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.pdf,.jpg,.jpeg,.png,.webp';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      validateUpload(file, PATIENT_MAX_FILE_SIZE);
      const config = await rpc('get_system_config');
      await uploadPatientDocument({ context: api.context, file, documentType: doc.document_type, replacesDocumentId: doc.document_id, config });
      toast(`${prettyDocumentType(doc.document_type)} replaced and sent for staff verification.`, 'success');
      modal.close();
      api.refresh?.();
      await openAppointmentDetail(appointmentId, api);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  input.click();
}

// Reschedule request: calendar and shift picker (same components as booking), and a footer summary.
function rsShortDate(iso) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(parseISODate(iso));
}

function rsDayHeading(iso) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'long', day: 'numeric' }).format(parseISODate(iso));
}

async function openRescheduleModal(appointment, api, { mode = 'reschedule' } = {}) {
  const isChange = mode === 'change';
  let config = await rpc('get_system_config');
  const minDate = addDays(manilaTodayISO(), Number(config?.min_lead_days ?? 1));
  const minParsed = parseISODate(minDate);
  const state = {
    month: monthDate(minParsed.getUTCFullYear(), minParsed.getUTCMonth()),
    availability: null,
    selectedDate: '',
    selectedSlot: ''
  };
  const loadMonth = async () => {
    const loaded = await loadAvailabilityForMonth(state.month.getUTCFullYear(), state.month.getUTCMonth());
    state.availability = loaded.availability;
    if (loaded.config) config = loaded.config;
  };
  await loadMonth();

  const currentDate = appointment.confirmed_date || appointment.requested_date;
  const currentShift = appointment.confirmed_start_time
    ? `${formatTime(appointment.confirmed_start_time)} to ${formatTime(appointment.confirmed_end_time)}`
    : shiftRangeText(slotDisplay(config, appointment.requested_time));

  const modal = openModal({
    title: isChange ? 'Change date' : 'Request a new schedule',
    subtitle: isChange
      ? 'Pick a new date and shift for your request. It stays a request until the clinic confirms it.'
      : 'Staff will review your new schedule. Your current appointment stays active until then.',
    size: 'medium',
    actions: []
  });
  modal.dialog.classList.add('rs-dialog');
  modal.footer.classList.add('rs-footer');

  function selectedSlotInfo() {
    const info = availabilityByDate(state.availability).get(state.selectedDate);
    return info?.slots?.find((slot) => slot.slot_id === state.selectedSlot) || null;
  }

  function render() {
    const ready = Boolean(state.selectedDate && state.selectedSlot);
    const slot = selectedSlotInfo();
    const target = ready
      ? `${rsDayHeading(state.selectedDate)} · ${slot?.label || slotDisplay(config, state.selectedSlot)}`
      : 'Choose a date and shift';

    modal.body.innerHTML = `
      <div class="rs-current">Current: <strong>${esc(rsShortDate(currentDate))} · ${esc(currentShift)}</strong></div>
      <div class="rs-grid">
        <section class="rs-cal"><div id="rs-calendar"></div></section>
        <section class="rs-side">
          ${state.selectedDate
            ? `<h3>${esc(rsDayHeading(state.selectedDate))}</h3><p class="rs-sub">Choose a shift</p><div id="rs-shifts"></div>`
            : '<h3>Choose a date</h3><p class="rs-sub">Pick an open day on the calendar to see its shifts.</p>'}
        </section>
      </div>`;

    renderAvailabilityCalendar({
      container: $('#rs-calendar', modal.body),
      monthDate: state.month,
      availability: state.availability,
      selectedDate: state.selectedDate,
      minDate,
      onSelect: (date) => { state.selectedDate = date; state.selectedSlot = ''; render(); },
      onMonthChange: async (nextMonth) => { state.month = nextMonth; await loadMonth(); render(); }
    });
    if (state.selectedDate) {
      renderTimeSlotPicker({
        container: $('#rs-shifts', modal.body),
        dateInfo: availabilityByDate(state.availability).get(state.selectedDate),
        config,
        selectedTime: state.selectedSlot,
        onSelect: (slotId) => { state.selectedSlot = slotId; render(); }
      });
    }

    modal.footer.innerHTML = `
      <p class="rs-change">Change to: <strong>${esc(target)}</strong></p>
      <div class="rs-actions">
        <button type="button" class="btn btn-secondary" data-rs-cancel>Cancel</button>
        <button type="button" class="btn btn-primary" data-rs-submit ${ready ? '' : 'disabled'}>${isChange ? 'Save new date' : 'Submit reschedule request'}</button>
      </div>`;
    $('[data-rs-cancel]', modal.footer).addEventListener('click', () => modal.close());
    $('[data-rs-submit]', modal.footer)?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const originalLabel = button.textContent;
      button.disabled = true;
      button.textContent = 'Submitting…';
      $('.rs-error', modal.body)?.remove();
      try {
          if (isChange) {
            await rpc('change_request_date', {
              p_appointment_id: appointment.appointment_id,
              p_new_date: state.selectedDate,
              p_new_time: state.selectedSlot
            });
          } else {
            await rpc('request_reschedule', {
              p_appointment_id: appointment.appointment_id,
              p_new_date: state.selectedDate,
              p_new_time: state.selectedSlot,
              p_reason: null
            });
          }
          // Keep the result in the same dialog so patients can see what happened.
          // A request for a confirmed appointment is not itself a confirmation.
          const heading = isChange ? 'Requested date changed' : 'Reschedule request sent';
          const message = isChange
            ? 'Your appointment is still a request. Staff must confirm it before it is scheduled.'
            : 'Staff will review your request. Your current appointment remains active until the change is approved.';
          modal.body.innerHTML = `<div class="state-card state-success" role="status" tabindex="-1"><span class="state-icon" aria-hidden="true">✓</span><h3>${esc(heading)}</h3><p>${esc(message)}</p></div>`;
          modal.footer.innerHTML = '<button type="button" class="btn btn-primary" data-rs-done>Done</button>';
          $('[data-rs-done]', modal.footer).addEventListener('click', () => modal.close());
          $('.state-success', modal.body)?.focus();
          // Refresh the underlying appointment list even if the patient closes the dialog.
          api.refresh();
      } catch (error) {
        const notice = document.createElement('div');
        notice.className = 'form-message form-message-error rs-error';
        notice.setAttribute('role', 'alert');
        notice.textContent = error instanceof Error ? error.message : 'Unable to submit your request. Please try again.';
        modal.body.prepend(notice);
      } finally {
        button.disabled = false;
        button.textContent = originalLabel;
      }
    });
  }

  render();
  return modal;
}

async function requestCancellation(appointment, api) {
  const modal = openModal({
    title: 'Cancel appointment',
    subtitle: `Appointment ${shortId(appointment.appointment_id)} · ${formatDate(appointment.confirmed_date || appointment.requested_date, true)}`,
    size: 'small',
    content: `<p>Are you sure you want to cancel this appointment? It will be cancelled immediately and remain in your appointment history.</p>
      <div class="form-field"><label for="cancellation-reason">Reason <span class="optional">Optional</span></label><textarea id="cancellation-reason" rows="3" placeholder="Add a reason"></textarea></div>`,
    actions: []
  });
  modal.setActions([
    { label: 'Keep appointment', class: 'btn-secondary' },
    { label: 'Submit cancellation', class: 'btn-danger', close: false, onClick: async () => {
      const buttons = Array.from(modal.footer.querySelectorAll('button'));
      buttons.forEach((button) => { button.disabled = true; });
      try {
        const reason = $('#cancellation-reason', modal.body)?.value?.trim() || null;
        const result = await rpc('request_cancellation', { p_appointment_id: appointment.appointment_id, p_reason: reason });
        // The live system and demo may use different cancellation policies.
        // Read the resulting appointment rather than assuming cancellation is immediate.
        let updated = result?.appointment || result;
        try { updated = (await rpc('get_appointment_detail', { p_appointment_id: appointment.appointment_id }))?.appointment || updated; } catch { /* show a neutral result below */ }
        const cancelled = updated?.is_cancelled === true || ['cancelled', 'canceled'].includes(String(updated?.status || '').toLowerCase());
        const pending = String(updated?.cancellation_request?.status || updated?.status || '').toLowerCase() === 'pending';
        const heading = cancelled ? 'Appointment cancelled' : pending ? 'Cancellation request sent' : 'Cancellation submitted';
        const message = cancelled ? 'Your appointment has been cancelled.' : pending
          ? 'Your request is waiting for staff review. Your appointment remains active until the cancellation is processed.'
          : 'Check your appointment status for the result, or contact the clinic if you need help.';
        modal.setContent(`<div class="state-card state-success" role="status" tabindex="-1"><span class="state-icon" aria-hidden="true">✓</span><h3>${esc(heading)}</h3><p>${esc(message)}</p></div>`);
        modal.setActions([{ label: 'Done', class: 'btn-primary' }]);
        $('.state-success', modal.body)?.focus();
        api.refresh();
      } catch (error) {
        let notice = $('.cancellation-error', modal.body);
        if (!notice) {
          notice = document.createElement('div');
          notice.className = 'form-message form-message-error cancellation-error';
          notice.setAttribute('role', 'alert');
          modal.body.prepend(notice);
        }
        notice.textContent = error instanceof Error ? error.message : 'Unable to submit cancellation. Please try again.';
      } finally {
        buttons.forEach((button) => { button.disabled = false; });
      }
      return false;
    } }
  ]);
}

function bindAppointmentActions(container, appointments, api) {
  const byId = new Map(appointments.map((a) => [a.appointment_id, a]));
  $$('[data-view]', container).forEach((button) => button.addEventListener('click', async () => {
    try { await openAppointmentDetail(button.dataset.view, api); } catch (error) { toast(error.message, 'error'); }
  }));
  $$('[data-print]', container).forEach((button) => button.addEventListener('click', async () => {
    try {
      const detail = await rpc('get_appointment_detail', { p_appointment_id: button.dataset.print });
      if (isCancelledAppointment(detail?.appointment)) { toast('This appointment has been cancelled and cannot be printed.', 'error'); return; }
      printPatientAppointmentCard(detail);
    } catch (error) { toast(error.message, 'error'); }
  }));
  $$('[data-reschedule]', container).forEach((button) => button.addEventListener('click', async () => {
    const appointment = byId.get(button.dataset.reschedule);
    if (appointment) await openRescheduleModal(appointment, api, { mode: isUnconfirmed(appointment) ? 'change' : 'reschedule' });
  }));
  $$('[data-change]', container).forEach((button) => button.addEventListener('click', async () => {
    const appointment = byId.get(button.dataset.change);
    if (appointment) await openRescheduleModal(appointment, api, { mode: 'change' });
  }));
  $$('[data-cancel]', container).forEach((button) => button.addEventListener('click', async () => {
    const appointment = byId.get(button.dataset.cancel);
    if (appointment) await requestCancellation(appointment, api);
  }));
}

function documentUploadCard({ type, readiness, context, config, onUploaded }) {
  const current = readiness.current;
  const canUpload = readiness.needsUpload;
  return `<article class="document-card" data-doc-type="${esc(type)}">
    <header><div><h3>${esc(prettyDocumentType(type))}</h3><p class="muted">${esc(documentMeta(current))}</p></div>${renderDocumentStatus(current)}</header>
    ${readiness.reusable ? '<div class="notice notice-success">Verified document is reusable for succeeding bookings.</div>' : ''}
    ${current?.correction_requested ? `<div class="notice notice-warning">Staff requested an updated copy: ${esc(current.correction_notes || 'Please upload a corrected document.')}</div>` : ''}
    ${canUpload ? `<div class="upload-drop">
      <span>Choose a replacement or new file <span class="required" title="Required">*</span></span>
      <div><button type="button" class="btn btn-secondary btn-small" data-choose-pdf>Choose PDF</button> <button type="button" class="btn btn-secondary btn-small" data-choose-image>Choose image</button></div>
      <input type="file" hidden accept=".pdf,application/pdf" data-doc-pdf />
      <input type="file" hidden accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" data-doc-image />
      <small class="field-hint" data-selected-file>No file selected</small>
      <small class="field-hint">PDF, JPEG, PNG or WebP; maximum 5 MB. Private Storage only.</small>
      <button type="button" class="btn btn-primary btn-small" data-doc-upload disabled>Upload document</button>
    </div>` : '<p class="muted">No replacement is required unless staff marks this document outdated, rejected, or in need of correction.</p>'}
  </article>`;
}

function bindDocumentUploads(container, { context, config, readiness, onUploaded }) {
  $$('[data-doc-type]', container).forEach((card) => {
    const type = card.dataset.docType;
    const item = readiness.find((r) => r.type === type);
    const pdfInput = $('[data-doc-pdf]', card);
    const imageInput = $('[data-doc-image]', card);
    const button = $('[data-doc-upload]', card);
    if (!pdfInput || !imageInput || !button || !item?.needsUpload) return;
    let file = null;
    $('[data-choose-pdf]', card).addEventListener('click', () => pdfInput.click());
    $('[data-choose-image]', card).addEventListener('click', () => imageInput.click());
    for (const input of [pdfInput, imageInput]) input.addEventListener('change', () => {
      if (!input.files?.[0]) return;
      file = input.files[0];
      $('[data-selected-file]', card).textContent = file.name;
      button.disabled = false;
    });
    button.addEventListener('click', async () => {
      if (!file) return;
      await withButton(button, async () => {
        await uploadPatientDocument({
          context,
          file,
          documentType: type,
          replacesDocumentId: item.current?.document_id || null,
          config
        });
        toast(`${prettyDocumentType(type)} uploaded for staff review.`, 'success');
        await onUploaded();
      }, { label: 'Uploading…' });
    });
  });
}

async function renderDashboard(container, api) {
  showLoading(container, 'Loading your dashboard…');
  const data = await loadPatientData(api.context);
  const { patient, medical, config, appointments, documents, sessions } = data;
  const completion = renderProfileCompletion(patient, medical, config);
  const today = manilaTodayISO();
  const byDate = (a) => String(a.confirmed_date || a.requested_date || '');
  const upcoming = appointments
    .filter((a) => !a.is_cancelled && a.appointment_status === 'Confirmed' && byDate(a) >= today)
    .sort((a, b) => byDate(a).localeCompare(byDate(b)))[0];
  const openRequest = appointments
    .filter((a) => !a.is_cancelled && ['Pending', 'Under Review'].includes(a.appointment_status))
    .sort((a, b) => byDate(a).localeCompare(byDate(b)))[0];
  const readiness = documentReadiness(config, documents);
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', hour12: false }).format(new Date())) % 24;
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const firstName = String(patient.full_name || api.context.displayName || '').trim().split(/\s+/)[0] || '';

  // Hero card: the next confirmed session, otherwise the open request, otherwise nothing booked.
  let hero;
  if (upcoming) {
    hero = `<p class="pd-eyebrow">Your next session</p>
      <h2 class="pd-hero-title">${esc(formatDate(byDate(upcoming), true))} · ${esc(formatTime(upcoming.confirmed_start_time))} – ${esc(formatTime(upcoming.confirmed_end_time))}</h2>
      <p class="pd-hero-sub">Reliance Dialysis Center, Mabini, Batangas</p>
      <span class="pd-pill">Confirmed</span>
      <div class="pd-hero-actions">
        <button type="button" class="pd-btn pd-btn-light" data-hero-reschedule="${esc(upcoming.appointment_id)}">Reschedule</button>
        <button type="button" class="pd-btn pd-btn-ghost" data-hero-cancel="${esc(upcoming.appointment_id)}">Cancel request</button>
      </div>`;
  } else if (openRequest) {
    const label = openRequest.appointment_status === 'Under Review' ? 'Under review' : 'Waiting for confirmation';
    hero = `<p class="pd-eyebrow">Your requested session</p>
      <h2 class="pd-hero-title">${esc(formatDate(openRequest.requested_date, true))}${openRequest.requested_time ? ` · ${esc(slotDisplay(config, openRequest.requested_time))}` : ''}</h2>
      <p class="pd-hero-sub">Reliance Dialysis Center, Mabini, Batangas</p>
      <span class="pd-pill">${esc(label)}</span>
      <div class="pd-hero-actions">
        <button type="button" class="pd-btn pd-btn-light" data-hero-reschedule="${esc(openRequest.appointment_id)}">Reschedule</button>
        <button type="button" class="pd-btn pd-btn-ghost" data-hero-cancel="${esc(openRequest.appointment_id)}">Cancel request</button>
      </div>`;
  } else {
    hero = `<p class="pd-eyebrow">Your next session</p>
      <h2 class="pd-hero-title">No session booked</h2>
      <p class="pd-hero-sub">Book a session to request your dialysis schedule.</p>
      <div class="pd-hero-actions"><button type="button" class="pd-btn pd-btn-light" data-nav="book-appointment">Book a session</button></div>`;
  }

  // Before your first session: profile plus each required document, counted as steps.
  const steps = [
    { label: 'Profile completed', done: completion.complete, action: 'Complete it' },
    ...readiness.map((r) => ({
      label: `${prettyDocumentType(r.type)} uploaded`,
      doneLabel: `✓ ${prettyDocumentType(r.type)} uploaded`,
      done: !!r.current && r.current.verification_status !== 'Rejected',
      action: 'Upload'
    }))
  ];
  const stepsDone = steps.filter((x) => x.done).length;
  const percent = steps.length ? Math.round((stepsDone / steps.length) * 100) : 0;
  const checklist = steps.map((x) => x.done
    ? `<div class="pd-step is-done"><span>${esc(x.doneLabel || `✓ ${x.label}`)}</span></div>`
    : `<div class="pd-step"><span>${esc(x.label.replace(' uploaded', ''))}</span><button type="button" class="pd-btn pd-btn-small" data-nav="my-records">${esc(x.action)}</button></div>`).join('');

  // Recent updates: the latest status-history entries across the patient's appointments.
  const updates = appointments
    .flatMap((a) => (a.status_history || []).map((h) => ({ ...h, appointmentId: a.appointment_id })))
    .filter((h) => h && h.timestamp)
    .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
    .slice(0, 3);
  const updatesHtml = updates.length
    ? updates.map((u) => `<div class="pd-update"><strong>${esc(patientHistoryText(u.event_type || u.status || 'Update'))}</strong><p>${esc(patientHistoryText(u.remarks))}</p><small>${esc(formatDateTime(u.timestamp))}</small></div>`).join('')
    : '<div class="empty-inline">No updates yet.</div>';

  // Latest session.
  const latest = sessions.slice().sort((a, b) => String(b.treatment_date || '').localeCompare(String(a.treatment_date || '')))[0];
  const latestHtml = latest
    ? `<p class="pd-latest-date">${esc(formatDate(latest.treatment_date, true))}</p>
       <p class="muted">Machine ${esc(data.machinesById.get(latest.machine_id)?.machine_code || '—')} · Pre ${esc(latest.pre_dialysis_weight ?? '—')} kg / Post ${esc(latest.post_dialysis_weight ?? '—')} kg</p>
       ${badge(latest.session_status)}`
    : '<p class="pd-latest-empty">No sessions yet.</p><p class="muted">Your weight and session results will appear here after your first treatment.</p>';

  container.innerHTML = `
    <div class="pd-header">
      <div>
        <h1 class="pd-greeting">${esc(greeting)}${firstName ? `, ${esc(firstName)}` : ''}</h1>
        <p class="muted">Here is what you need to know today.</p>
      </div>
      <button type="button" class="pd-btn pd-btn-primary" data-nav="book-appointment">Book a session</button>
    </div>
    <div class="pd-top">
      <section class="pd-hero">${hero}</section>
      <section class="card pd-side">
        <h2 class="pd-side-title">Before your first session</h2>
        <p class="muted">${stepsDone} of ${steps.length} steps done</p>
        <div class="pd-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${percent}%"></span></div>
        <div class="pd-steps">${checklist}</div>
      </section>
    </div>
    <div class="pd-bottom">
      <section class="card pd-side">
        <h2 class="pd-side-title">Recent updates</h2>
        ${updatesHtml}
      </section>
      <section class="card pd-side">
        <h2 class="pd-side-title">Latest session</h2>
        ${latestHtml}
        <p><button type="button" class="pd-link" data-nav="my-records">View all records</button></p>
      </section>
    </div>`;
  $$('[data-nav]', container).forEach((button) => button.addEventListener('click', () => api.navigate(button.dataset.nav)));
  $$('[data-hero-reschedule]', container).forEach((button) => button.addEventListener('click', () => api.navigate('book-appointment', { appointment_id: button.dataset.heroReschedule, action: 'reschedule' })));
  $$('[data-hero-cancel]', container).forEach((button) => button.addEventListener('click', () => api.navigate('book-appointment', { appointment_id: button.dataset.heroCancel, action: 'cancel' })));
  bindAppointmentActions(container, appointments, api);
}

// Appointment tracker: follows the most recent request through its stages.
const TRACKER_STAGES = [
  { status: 'Pending', label: 'Request sent', note: 'Your request was submitted.' },
  { status: 'Under Review', label: 'Documents review', note: 'Staff are checking your documents' },
  { status: 'Confirmed', label: 'Confirmed', note: 'Machine assigned by staff' }
];

const CLINIC_LOCATION = 'Reliance Dialysis Center, Mabini, Batangas';

function trackerStatusLabel(appt) {
  if (appt.is_cancelled) return 'Cancelled';
  const labels = { Pending: 'Waiting for confirmation', 'Under Review': 'Documents under review', Confirmed: 'Confirmed', Rejected: 'Not approved' };
  return labels[appt.appointment_status] || appt.appointment_status || 'Submitted';
}

function shiftRangeText(text) {
  return String(text || '—').replace(/\s*[–—-]\s*/, ' to ');
}

function trackedAppointment(appointments = [], todayISO = manilaTodayISO()) {
  const list = appointments.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  return list.find((a) => !a.is_cancelled
    && TRACKER_STAGES.some((stage) => stage.status === a.appointment_status)
    && String(a.confirmed_date || a.requested_date || '') >= todayISO) || null;
}

// An open request blocks new bookings until it is completed, cancelled, or rejected.
function hasActiveAppointment(appointments = [], todayISO = manilaTodayISO()) {
  return appointments.some((a) => !a.is_cancelled
    && TRACKER_STAGES.some((stage) => stage.status === a.appointment_status)
    && String(a.confirmed_date || a.requested_date || '') >= todayISO);
}

function stageTimestamp(appt, status) {
  const entry = (appt.status_history || []).find((item) => item.status === status);
  return entry?.timestamp ? formatDateTime(entry.timestamp) : '';
}

// Tracker layout: details card (left) beside the stage tracker and change actions (right).
function appointmentTracker(appt, config, data = {}) {
  const cancelled = Boolean(appt.is_cancelled);
  const rejected = appt.appointment_status === 'Rejected';
  const open = !cancelled && !rejected;
  const current = TRACKER_STAGES.findIndex((stage) => stage.status === appt.appointment_status);
  const last = TRACKER_STAGES.length - 1;
  const steps = TRACKER_STAGES.map((stage, index) => {
    let cls = 'upcoming';
    if (open && current >= 0) {
      if (index < current || (index === current && current === last)) cls = 'done';
      else if (index === current) cls = 'active';
    }
    const when = stageTimestamp(appt, stage.status);
    const detail = cls === 'done' && when ? when : stage.note;
    return `<div class="pt-step ${cls}"><span class="pt-dot">${index + 1}</span><div><strong>${esc(stage.label)}</strong><small>${esc(detail)}</small></div></div>`;
  }).join('');

  const confirmed = Boolean(appt.confirmed_date);
  const shift = confirmed && appt.confirmed_start_time
    ? `${formatTime(appt.confirmed_start_time)} to ${formatTime(appt.confirmed_end_time)}`
    : shiftRangeText(slotDisplay(config, appt.requested_time));
  const rows = [
    ['Date', formatDate(appt.confirmed_date || appt.requested_date, true)],
    ['Shift', shift],
    ['Patient', data.patient?.full_name || '—'],
    ['Location', CLINIC_LOCATION],
    ['Requested on', formatDateTime(appt.created_at)]
  ];
  const id = esc(appt.appointment_id);

  const notices = `${cancelled ? '<div class="notice notice-warning">This appointment was cancelled.</div>' : ''}
    ${rejected ? '<div class="notice notice-warning">This request was not approved. You can submit a new request.</div>' : ''}
    ${appt.reschedule_requested ? '<div class="notice notice-info">A reschedule request is pending staff review.</div>' : ''}
    ${!cancelled && appt.cancellation_request?.status === 'Pending' ? '<div class="notice notice-warning">Your earlier cancellation request is still pending, so this appointment is active. Try cancelling again or contact the clinic.</div>' : ''}
    ${appt.confirmed_date && !cancelled ? `<div class="notice notice-success">Confirmed for <strong>${esc(formatDate(appt.confirmed_date, true))}</strong>${appt.confirmed_start_time ? `, ${esc(formatTime(appt.confirmed_start_time))} – ${esc(formatTime(appt.confirmed_end_time))}` : ''}.</div>` : ''}`;

  const side = open ? `<div class="pt-side">
      <section class="card pt-panel">
        <h3>Appointment tracker</h3>
        <div class="pt-steps" aria-label="Appointment progress">${steps}</div>
      </section>
      <section class="card pt-panel">
        <h3>Need to change this?</h3>
        <p>${appt.reschedule_requested ? 'Your reschedule request is waiting for staff review.' : 'Staff will review your change. Your current request stays active until then.'}</p>
        <button type="button" class="btn btn-primary pt-full" data-tracker-reschedule="${id}" ${appt.reschedule_requested ? 'disabled' : ''}>${isUnconfirmed(appt) ? 'Change date' : 'Request a new schedule'}</button>
        <button type="button" class="btn pt-full pt-cancel" data-cancel="${id}" >${appt.cancellation_request?.status === 'Pending' ? 'Try cancellation again' : 'Cancel this request'}</button>
      </section>
    </div>` : '';

  return `<section class="pt-wrap">
    <div class="pt-head"><h2>Your appointment request</h2><p>You can book again once this request is completed, cancelled, or rejected.</p><button type="button" class="btn btn-secondary btn-small" data-refresh-book>Refresh status</button></div>
    ${notices}
    <div class="pt-grid${open ? '' : ' is-single'}">
      <section class="card pt-details">
        <div class="pt-band">
          <div><span class="pt-eyebrow">Appointment details</span><strong class="pt-id">#${esc(shortId(appt.appointment_id))}</strong></div>
          <span class="pt-status">${esc(trackerStatusLabel(appt))}</span>
        </div>
        <dl class="pt-rows">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${!isCancelledAppointment(appt) ? `<div class="pt-actions">
          <button type="button" class="btn btn-primary btn-small" data-print="${id}">Print / Save as PDF</button>
        </div>` : ''}
      </section>
      ${side}
    </div>
  </section>`;
}

async function renderBookAppointment(container, api) {
  showLoading(container, 'Loading booking workspace…');
  const data = await loadPatientData(api.context);
  const today = parseISODate(manilaTodayISO());
  const state = {
    step: 1,
    month: monthDate(today.getUTCFullYear(), today.getUTCMonth()),
    availability: null,
    selectedDate: '',
    selectedSlot: '',
    submitted: null,
    apptFilter: 'upcoming'
  };

  async function ensureAvailability() {
    const loaded = await loadAvailabilityForMonth(state.month.getUTCFullYear(), state.month.getUTCMonth());
    state.availability = loaded.availability;
    if (loaded.config) data.config = loaded.config;
  }

  async function refreshData() {
    Object.assign(data, await loadPatientData(api.context));
  }

  function profileComplete() {
    return renderProfileCompletion(data.patient, data.medical, data.config).complete;
  }

  // Booking tabs: Schedule (date and shift), Documents, Done (review and send).
  const skipDocuments = () => skipBookingDocumentStep(data.appointments, documentReadiness(data.config, data.documents));
  const bookingSteps = () => skipDocuments() ? [[1, 'Schedule'], [3, 'Confirm']] : [[1, 'Schedule'], [2, 'Documents'], [3, 'Confirm']];

  function tabBar() {
    return `<nav class="book-tabs" aria-label="Booking progress">${bookingSteps().map(([n, label], index) => {
      const displayNumber = index + 1;
      if (n < state.step) return `<button type="button" class="book-tab is-done" data-goto="${n}">✓ ${esc(label)}</button>`;
      if (n === state.step) return `<button type="button" class="book-tab is-active" disabled>${displayNumber} ${esc(label)}</button>`;
      return `<button type="button" class="book-tab" disabled>${displayNumber} ${esc(label)}</button>`;
    }).join('')}</nav>`;
  }

  function shortDate(iso) {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(parseISODate(iso));
  }

  function longDate(iso) {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(parseISODate(iso));
  }

  function shiftLabel() {
    const info = availabilityByDate(state.availability).get(state.selectedDate);
    const slot = info?.slots?.find((s) => s.slot_id === state.selectedSlot);
    return slot?.label || slotDisplay(data.config, state.selectedSlot);
  }

  function bottomBar(actions, summary = null) {
    const text = summary || (state.selectedDate
      ? `Selected: <strong>${esc(shortDate(state.selectedDate))}${state.selectedSlot ? ` · ${esc(shiftLabel())}` : ''}</strong>`
      : 'Select a date and shift to continue.');
    return `<div class="book-bottombar"><p class="book-summary">${text}</p><div class="book-actions">${actions}</div></div>`;
  }

  function wizardShell(body, actions, { heading = '', summary = null } = {}) {
    const head = heading ? `<div class="book-step-heading">${heading}</div>` : '';
    return `<section class="book-wizard">${head}${tabBar()}${body}${bottomBar(actions, summary)}</section>`;
  }

  function renderScheduleStep() {
    if (!profileComplete()) {
      // Locked until the personal and medical profiles are complete.
      return wizardShell(`
        <div class="card state-card state-empty" style="margin:.5rem 0">
          <span class="state-icon" aria-hidden="true">!</span>
          <h3>Complete your profile first</h3>
          <p>You can't choose a date until your personal and medical profiles are complete.</p>
          <div class="inline-actions" style="justify-content:center">
            <button type="button" class="btn btn-primary" data-edit-profile="1">Update personal profile</button>
            <button type="button" class="btn btn-primary" data-edit-profile="2">Update medical profile</button>
          </div>
        </div>
      `, `<button type="button" class="btn book-continue" disabled>Continue</button>`);
    }
    return wizardShell(`
      <div class="book-schedule">
        <section class="card book-panel">
          <div id="availability-calendar" class="book-calendar"></div>
        </section>
        <section class="card book-panel">
          ${state.selectedDate
            ? `<h3 class="book-panel-title">${esc(longDate(state.selectedDate))}</h3><p class="muted">Choose a shift</p><div id="time-slot-picker"></div>`
            : `<h3 class="book-panel-title">Choose a date</h3><p class="muted">Pick an open day on the calendar to see its shifts.</p>`}
        </section>
      </div>
    `, `<button type="button" class="btn book-continue" data-step-next ${state.selectedDate && state.selectedSlot ? '' : 'disabled'}>Continue</button>`);
  }

  function renderDocumentsStep() {
    const readiness = documentReadiness(data.config, data.documents);
    const ready = readiness.every((r) => r.submitted && !r.needsUpload);
    const count = readiness.filter((r) => r.submitted).length;
    const quick = { 1: 'One', 2: 'Two' }[readiness.length] || String(readiness.length);
    const heading = `<h2>Upload your documents</h2><p>${esc(quick)} quick upload${readiness.length === 1 ? '' : 's'}, then you're done. Staff will confirm your schedule.</p>`;
    return wizardShell(`
      <section class="card book-doc-card">
        ${readiness.map((r, i) => bookingDocumentRow({ item: r, index: i })).join('')}
      </section>
      <p class="book-doc-note">Your documents are private and only seen by authorized staff.</p>
    `, `<button type="button" class="btn btn-secondary" data-step-back>Back</button>
       <button type="button" class="btn btn-primary" data-step-next ${ready ? '' : 'disabled'}>Continue to confirmation</button>`, {
      heading,
      summary: `${esc(count)} of ${esc(readiness.length)} uploaded`
    });
  }

  // One document row: numbered (or checked when uploaded), with Take photo / Choose file, or Replace.
  function bookingDocumentRow({ item, index }) {
    const cur = item.current;
    const done = item.submitted && !item.needsUpload;
    const hint = /nephrolog/i.test(item.type)
      ? 'A letter from your kidney doctor. PDF, JPG or PNG.'
      : 'A clear photo or scan of a government-issued ID. PDF, JPG or PNG.';
    let meta = esc(hint);
    if (done) {
      const status = cur.verification_status === 'Verified' ? 'Verified' : 'Submitted';
      meta = `${esc(cur.file_name || 'Uploaded file')} · ${esc(formatBytes(cur.file_size))} · ${esc(status)}`;
    }
    const warning = item.needsUpload && cur
      ? `<p class="doc-row-warning">${esc(cur.correction_notes || 'Staff asked for a new copy. Please upload it again.')}</p>` : '';
    const actions = done
      ? `<button type="button" class="doc-link" data-doc-choose-pdf>Replace with PDF</button> <button type="button" class="doc-link" data-doc-choose-image>Replace with image</button>`
      : `<button type="button" class="btn btn-secondary btn-small" data-doc-camera>Take photo</button>
         <button type="button" class="btn btn-secondary btn-small" data-doc-choose-image>Choose image</button>
         <button type="button" class="btn btn-primary btn-small" data-doc-choose-pdf>Choose PDF</button>`;
    return `<div class="doc-row${done ? ' is-done' : ''}" data-doc-row="${esc(index)}">
      <span class="doc-badge" aria-hidden="true">${done ? '✓' : index + 1}</span>
      <div class="doc-row-body"><strong>${esc(prettyDocumentType(item.type))}</strong><span class="muted">${meta}</span>${warning}</div>
      <div class="doc-row-actions">${actions}</div>
      <input type="file" hidden accept=".pdf,application/pdf" data-doc-pdf>
      <input type="file" hidden accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" data-doc-image>
      <input type="file" hidden accept="image/*" capture="environment" data-doc-photo>
    </div>`;
  }

  // Choosing or photographing a file uploads it straight away; a failed upload re-enables the row.
  function bindBookingDocuments(container, { context, config, readiness, onUploaded }) {
    $$('[data-doc-row]', container).forEach((row) => {
      const item = readiness[Number(row.dataset.docRow)];
      if (!item) return;
      const pdfInput = $('[data-doc-pdf]', row);
      const imageInput = $('[data-doc-image]', row);
      const photoInput = $('[data-doc-photo]', row);
      const upload = async (input) => {
        const picked = input.files?.[0];
        input.value = '';
        if (!picked) return;
        const buttons = $$('button', row);
        buttons.forEach((b) => { b.disabled = true; });
        try {
          await uploadPatientDocument({
            context,
            file: picked,
            documentType: item.type,
            replacesDocumentId: item.current?.document_id || null,
            config
          });
          toast(`${prettyDocumentType(item.type)} uploaded for staff review.`, 'success');
          await onUploaded();
        } catch (error) {
          buttons.forEach((b) => { b.disabled = false; });
          toast(error.message || 'The file could not be uploaded.', 'error');
        }
      };
      $('[data-doc-choose-pdf]', row)?.addEventListener('click', () => pdfInput.click());
      $('[data-doc-choose-image]', row)?.addEventListener('click', () => imageInput.click());
      $('[data-doc-camera]', row)?.addEventListener('click', () => photoInput.click());
      pdfInput.addEventListener('change', () => upload(pdfInput));
      imageInput.addEventListener('change', () => upload(imageInput));
      photoInput.addEventListener('change', () => upload(photoInput));
    });
  }

  function renderConfirmationStep() {
    const readiness = documentReadiness(data.config, data.documents);
    const ready = readiness.every((r) => r.submitted && !r.needsUpload);
    const docs = readiness.map((r) => `${esc(prettyDocumentType(r.type))}: ${r.needsUpload ? 'Update required' : r.verified ? 'Verified and reused' : 'Submitted and reused'}`).join('<br>');
    const heading = '<h2>Confirm your request</h2><p>Check the details below, then send your schedule request to staff.</p>';
    return wizardShell(`
      <section class="card book-panel">
        <dl class="book-review">
          <div><dt>Date</dt><dd>${esc(longDate(state.selectedDate))}</dd></div>
          <div><dt>Shift</dt><dd>${esc(shiftLabel())}</dd></div>
          <div><dt>Documents</dt><dd>${docs}</dd></div>
        </dl>
        <p class="shift-note">This is a request. Staff reviews your documents, then confirms your final schedule and assigns a machine.</p>
      </section>
    `, `<button type="button" class="btn btn-secondary" data-step-back>Back</button>
       <button type="button" class="btn btn-primary" data-step-submit ${ready ? '' : 'disabled'}>Request schedule</button>`, { heading });
  }

  function renderDoneStep() {
    return `<section class="card wizard-card">
      <div class="state-card state-success"><span class="state-icon" aria-hidden="true">✓</span><h3>Schedule request sent</h3><p>Request ${esc(shortId(state.submitted.appointment_id))} is now Pending. Staff will review your documents and assign a machine.</p></div>
      <div class="wizard-actions"><button type="button" class="btn btn-primary" data-step-done>Back to my appointments</button></div>
    </section>`;
  }

  function appointmentsCard() {
    const sortByNewest = (x, y) => String(y.confirmed_date || y.requested_date || '').localeCompare(String(x.confirmed_date || x.requested_date || ''))
      || String(y.created_at || '').localeCompare(String(x.created_at || ''));
    const buckets = { all: [...data.appointments], upcoming: [], past: [], cancelled: [] };
    for (const a of data.appointments) buckets[apptBucket(a)].push(a);
    buckets.all.sort(sortByNewest);
    buckets.upcoming.sort((x, y) => String(x.confirmed_date || x.requested_date || '').localeCompare(String(y.confirmed_date || y.requested_date || ''))
      || String(y.created_at || '').localeCompare(String(x.created_at || '')));
    buckets.past.sort(sortByNewest);
    buckets.cancelled.sort(sortByNewest);
    const current = state.apptFilter in buckets ? state.apptFilter : 'upcoming';
    const rows = buckets[current];
    const emptyText = { all: 'No appointments yet.', upcoming: 'You have no upcoming appointments.', past: 'No past appointments yet.', cancelled: 'No cancelled appointments.' }[current];

    const filters = [['all', `All · ${buckets.all.length}`], ['upcoming', `Upcoming · ${buckets.upcoming.length}`], ['past', 'Past'], ['cancelled', 'Cancelled']]
      .map(([key, label]) => `<button type="button" class="ap-pill${current === key ? ' is-active' : ''}" data-appt-filter="${key}" aria-pressed="${current === key}">${esc(label)}</button>`).join('');

    const actions = (a) => {
      const view = `<button type="button" class="btn btn-secondary btn-small" data-view="${esc(a.appointment_id)}">View</button>`;
      if (apptBucket(a) !== 'upcoming') return view;
      const reschedule = a.reschedule_requested ? '' : (isUnconfirmed(a)
        ? `<button type="button" class="ap-menu-item" data-change="${esc(a.appointment_id)}">Change date</button>`
        : `<button type="button" class="ap-menu-item" data-reschedule="${esc(a.appointment_id)}">Request reschedule</button>`);
      return `${view}<details class="ap-menu"><summary class="ap-more" aria-label="More actions for this appointment">⋯</summary>
        <div class="ap-menu-list">${reschedule}<button type="button" class="ap-menu-item is-danger" data-cancel="${esc(a.appointment_id)}" >${a.cancellation_request?.status === 'Pending' ? 'Try cancellation again' : 'Cancel appointment'}</button></div></details>`;
    };

    const table = rows.length ? `<div class="ap-table-wrap"><table class="ap-table">
        <thead><tr><th>Date</th><th>Time slot</th><th>Status</th><th class="ap-actions-col">Actions</th></tr></thead>
        <tbody>${rows.map((a) => `<tr>
          <td>${apptDateBlock(a)}</td>
          <td>${apptTimeCell(a, data.config)}</td>
          <td><div class="ap-status">${appointmentStatusBadges(a)}</div><small class="ap-note">${esc(apptNote(a))}</small></td>
          <td class="ap-actions-col"><div class="ap-actions">${actions(a)}</div></td>
        </tr>`).join('')}</tbody>
      </table></div>`
      : `<div class="state-card state-empty"><h3>Nothing here</h3><p>${esc(emptyText)}</p></div>`;

    return `<section class="card ap-card">
      <div class="card-header"><div><h2>My appointments</h2><p>Your requests and their current status.</p></div><button type="button" class="btn btn-secondary btn-small" data-refresh-book>Refresh</button></div>
      <div class="ap-filters" role="group" aria-label="Filter appointments">${filters}</div>
      ${table}
    </section>`;
  }

  function trackerCard() {
    const appt = trackedAppointment(data.appointments);
    return appt ? appointmentTracker(appt, data.config, data) : '';
  }

  function header() {
    const appointment = trackedAppointment(data.appointments);
    if (appointment?.appointment_status === 'Confirmed') {
      return renderSectionHeader({ eyebrow: 'Patient', title: 'My Appointment', subtitle: 'Your appointment is confirmed. View the details and manage your request below.' });
    }
    if (appointment) {
      return renderSectionHeader({ eyebrow: 'Patient', title: 'My Appointment', subtitle: 'Your request has been submitted. Staff will review it and confirm your schedule and machine.' });
    }
    return renderSectionHeader({ eyebrow: 'Patient', title: 'Book Appointment', subtitle: 'Choose your preferred date and shift. Our staff will confirm your final schedule and machine.' });
  }

  async function render() {
    if (state.submitted) {
      container.innerHTML = `${header()}<div class="panel-stack">${renderDoneStep()}${trackerCard()}${appointmentsCard()}</div>`;
    } else if (hasActiveAppointment(data.appointments)) {
      // Booking steps are hidden while a request is open; the tracker and reschedule stay visible.
      container.innerHTML = `${header()}<div class="panel-stack">${trackerCard()}${appointmentsCard()}</div>`;
    } else if (state.step === 1) {
      container.innerHTML = `${header()}<div class="panel-stack">${renderScheduleStep()}${trackerCard()}${appointmentsCard()}</div>`;
      if (profileComplete()) {
        renderAvailabilityCalendar({
          container: $('#availability-calendar', container),
          monthDate: state.month,
          availability: state.availability,
          selectedDate: state.selectedDate,
          onSelect: (date) => { state.selectedDate = date; state.selectedSlot = ''; render(); },
          onMonthChange: async (nextMonth) => { state.month = nextMonth; await ensureAvailability(); render(); }
        });
        const pickerHost = $('#time-slot-picker', container);
        if (pickerHost) {
          renderTimeSlotPicker({
            container: pickerHost,
            dateInfo: availabilityByDate(state.availability).get(state.selectedDate),
            config: data.config,
            selectedTime: state.selectedSlot,
            onSelect: (slot) => { state.selectedSlot = slot; render(); }
          });
        }
      }
    } else if (state.step === 2) {
      container.innerHTML = `${header()}<div class="panel-stack">${renderDocumentsStep()}${trackerCard()}${appointmentsCard()}</div>`;
      const readiness = documentReadiness(data.config, data.documents);
      bindBookingDocuments(container, {
        context: api.context,
        config: data.config,
        readiness,
        onUploaded: async () => { await refreshData(); render(); }
      });
    } else {
      container.innerHTML = `${header()}<div class="panel-stack">${renderConfirmationStep()}${trackerCard()}${appointmentsCard()}</div>`;
    }

    $$('[data-edit-profile]', container).forEach((button) => button.addEventListener('click', () => api.openProfile({ startStep: Number(button.dataset.editProfile) })));
    $('[data-step-back]', container)?.addEventListener('click', () => { state.step = state.step === 3 && skipDocuments() ? 1 : Math.max(1, state.step - 1); render(); });
    $$('[data-goto]', container).forEach((button) => button.addEventListener('click', () => { state.step = Number(button.dataset.goto); render(); }));
    $('[data-step-next]', container)?.addEventListener('click', () => { state.step = state.step === 1 && skipDocuments() ? 3 : Math.min(3, state.step + 1); render(); });
    $('[data-step-submit]', container)?.addEventListener('click', async (event) => {
      await withButton(event.currentTarget, async () => {
        const result = await rpc('create_appointment_request', {
          p_requested_date: state.selectedDate,
          p_requested_time: state.selectedSlot,
          p_notes: null
        });
        state.submitted = result;
        await refreshData();
        toast('Schedule request sent. Staff will review documents and assign a machine.', 'success');
        render();
      }, { label: 'Requesting…' });
    });
    $('[data-step-done]', container)?.addEventListener('click', () => {
      state.submitted = null; state.step = 1; state.selectedDate = ''; state.selectedSlot = ''; render();
    });
    $$('[data-refresh-book]', container).forEach((button) => button.addEventListener('click', async () => { try { await refreshData(); await render(); } catch (error) { toast(error.message || 'Could not refresh appointment status.', 'error'); } }));
    $$('[data-appt-filter]', container).forEach((button) => button.addEventListener('click', () => { state.apptFilter = button.dataset.apptFilter; render(); }));
    bindApptMenus();
    $$('[data-tracker-reschedule]', container).forEach((button) => button.addEventListener('click', async () => {
      const appt = data.appointments.find((a) => a.appointment_id === button.dataset.trackerReschedule);
      if (appt) await openRescheduleModal(appt, api, { mode: isUnconfirmed(appt) ? 'change' : 'reschedule' });
    }));
    bindAppointmentActions(container, data.appointments, api);
  }

  await ensureAvailability();
  await render();
  // Refresh an open tracker without interrupting a booking wizard. Stop when the
  // user leaves this view or a newer instance replaces it.
  const refreshToken = Symbol('booking-view');
  container.bookingRefreshToken = refreshToken;
  const refreshTracker = async () => {
    if (!container.isConnected || container.bookingRefreshToken !== refreshToken || !container.querySelector('.pt-wrap')) return;
    try {
      const client = await getSupabase();
      const appointments = await selectOrThrow(client.from('appointments').select('*').eq('patient_id', api.context.patientId).order('created_at', { ascending: false }));
      if (!container.isConnected || container.bookingRefreshToken !== refreshToken || !container.querySelector('.pt-wrap')) return;
      if (JSON.stringify(appointments) !== JSON.stringify(data.appointments)) {
        data.appointments = appointments;
        await render();
      }
    } catch (_) { /* Keep the last known state; manual refresh reports errors. */ }
    if (container.isConnected && container.bookingRefreshToken === refreshToken && container.querySelector('.pt-wrap')) setTimeout(refreshTracker, 15000);
  };
  if (container.querySelector('.pt-wrap')) setTimeout(refreshTracker, 15000);
  const focusId = api.params.get('appointment_id');
  const focusAction = api.params.get('action');
  if (focusId && ['reschedule', 'change-date', 'cancel'].includes(focusAction)) {
    // Dashboard shortcut: clear the one-time params so a refresh does not open the dialog again.
    const url = new URL(location.href);
    url.searchParams.delete('appointment_id');
    url.searchParams.delete('action');
    history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setTimeout(async () => {
      try {
        const appointment = data.appointments.find((a) => a.appointment_id === focusId);
        if (!appointment) return;
        // Unconfirmed requests change the date directly; confirmed ones go to staff as a reschedule.
        if (focusAction === 'reschedule' || focusAction === 'change-date') await openRescheduleModal(appointment, api, { mode: isUnconfirmed(appointment) ? 'change' : 'reschedule' });
        else await requestCancellation(appointment, api);
      } catch (error) { toast(error.message, 'error'); }
    }, 150);
  } else if (focusId) {
    setTimeout(async () => {
      try { await openAppointmentDetail(focusId, api); } catch (error) { toast(error.message, 'error'); }
    }, 150);
  }
}

async function renderMyRecords(container, api) {
  showLoading(container, 'Loading My Records…');
  const data = await loadPatientData(api.context);
  const tab = ['medical', 'documents', 'history'].includes(api.params.get('tab')) ? api.params.get('tab') : 'medical';
  const { patient, medical, config, documents, appointments } = data;
  const readiness = documentReadiness(config, documents);
  const tabs = `<div class="rec-tabs" role="tablist" aria-label="My Records categories">
    <button type="button" class="rec-tab ${tab === 'medical' ? 'active' : ''}" data-tab="medical">Profile</button>
    <button type="button" class="rec-tab ${tab === 'history' ? 'active' : ''}" data-tab="history">Appointment history</button>
    <button type="button" class="rec-tab ${tab === 'documents' ? 'active' : ''}" data-tab="documents">Documents</button>
  </div>`;

  // Profile tab: personal details and the baseline clinical values only. Treatment records stay with staff.
  function medicalTab() {
    const value = (v) => esc(v ?? '—');
    const field = (label, v, wide = false) => `<div${wide ? ' class="pr-wide"' : ''}><dt>${esc(label)}</dt><dd>${value(v)}</dd></div>`;
    return `<div class="panel-stack">
      <section class="card pr-card">
        <div class="pr-head"><h2>Profile</h2><p>Official treatment records are maintained by clinic staff.</p></div>
        <dl class="pr-grid">
          ${field('Full name', patient.full_name)}
          ${field('Date of birth', formatDate(patient.date_of_birth))}
          ${field('Sex', patient.sex_other || patient.sex)}
          ${field('Contact number', patient.contact_number)}
          ${field('Address', patient.address)}
          ${field('Height', medical.height ? `${medical.height} cm` : null)}
          ${field('Baseline weight', medical.weight ? `${medical.weight} kg` : null)}
          ${field('Blood type', medical.blood_type)}
          ${field('Diagnosis', medical.diagnosis, true)}
        </dl>
        <div class="pr-foot">
          <p>You can update your contact number and address.</p>
          <button type="button" class="btn btn-secondary btn-small" data-edit-profile>Edit contact details</button>
        </div>
      </section>
    </div>`;
  }

  function documentsTab() {
    return `<div class="panel-stack">
      <section class="card"><div class="card-header"><div><h2>Required document uploads</h2><p>Your submitted files and their status.</p></div></div>
        <div class="document-list">${readiness.map((r) => documentUploadCard({ type: r.type, readiness: r, context: api.context, config })).join('')}</div>
      </section>
      <section class="card"><div class="card-header"><div><h2>All submitted documents</h2><p>Preview and download use short-lived signed links from private Storage.</p></div></div>
        ${renderTable({
          columns: [
            { label: 'Category', render: (d) => esc(prettyDocumentType(d.document_type)) },
            { label: 'Filename', render: (d) => esc(d.file_name) },
            { label: 'Version', render: (d) => esc(d.version) },
            { label: 'Status', render: (d) => renderDocumentStatus(d) },
            { label: 'Uploaded', render: (d) => esc(formatDateTime(d.uploaded_at)) },
            { label: 'Actions', render: (d) => `<button type="button" class="btn btn-secondary btn-small" data-doc-preview="${esc(d.document_id)}">Preview</button> <button type="button" class="btn btn-ghost btn-small" data-doc-download="${esc(d.document_id)}">Download</button>` }
          ],
          rows: documents,
          emptyTitle: 'No documents submitted',
          emptyMessage: 'Upload required documents from the booking wizard or this section.'
        })}
      </section>
    </div>`;
  }

  function historyTab() {
    return `<section class="card"><div class="card-header"><div><h2>Appointment history</h2><p>Your appointment requests and their current status.</p></div></div>${appointmentTable(appointments, { showActions: false })}</section>`;
  }

  container.innerHTML = `${renderSectionHeader({ eyebrow: 'Patient', title: 'My Records', subtitle: 'A read-only view of your profile, documents and appointment requests.' })}<div class="panel-stack">${tabs}${tab === 'medical' ? medicalTab() : tab === 'documents' ? documentsTab() : historyTab()}</div>`;
  $$('[data-tab]', container).forEach((button) => button.addEventListener('click', () => api.navigate('my-records', { tab: button.dataset.tab })));
  $('[data-edit-profile]', container)?.addEventListener('click', () => api.openProfile());
  if (tab === 'documents') {
    bindDocumentUploads(container, {
      context: api.context,
      config,
      readiness,
      onUploaded: async () => { await renderMyRecords(container, api); }
    });
    $$('[data-doc-preview]', container).forEach((button) => button.addEventListener('click', async () => {
      const doc = documents.find((d) => d.document_id === button.dataset.docPreview);
      if (doc) await openDocument(doc, 'preview');
    }));
    $$('[data-doc-download]', container).forEach((button) => button.addEventListener('click', async () => {
      const doc = documents.find((d) => d.document_id === button.dataset.docDownload);
      if (doc) await openDocument(doc, 'download');
    }));
  }
}

// Shown in place of the dashboard, appointments and records until the medical profile is saved.
function renderMedicalGate(container, context) {
  const missingPersonal = !context?.patient?.date_of_birth;
  container.innerHTML = `<section class="card"><div class="state-card state-empty"><span class="state-icon" aria-hidden="true">!</span><h3>${missingPersonal ? 'Complete your personal & medical information' : 'Complete your medical information'}</h3><p>Your dashboard, appointments and records open after your profile is saved.</p><button type="button" class="btn btn-primary" data-open-medical>${missingPersonal ? 'Complete profile information' : 'Complete medical information'}</button></div></section>`;
  $('[data-open-medical]', container).addEventListener('click', () => openRequiredMedicalProfile(context));
}

async function init() {
  const context = await guardRole('patient');
  if (!context.patientId) throw new Error('No active patient record was found for this account.');
  sessionStorage.removeItem(ONBOARDING_KEY);
  const locked = !(await patientMedicalComplete(context));
  const lockedRender = (container) => renderMedicalGate(container, context);
  await setupPanel({
    role: 'patient',
    context,
    sidebar: SIDEBAR,
    defaultSection: 'dashboard',
    chatbot: true,
    sections: locked ? {
      dashboard: { render: lockedRender },
      'book-appointment': { render: lockedRender },
      'my-records': { render: lockedRender }
    } : {
      dashboard: { render: renderDashboard },
      'book-appointment': { render: renderBookAppointment },
      'my-records': { render: renderMyRecords }
    }
  });
  if (locked) openRequiredMedicalProfile(context);
}

init().catch((error) => {
  const app = $('#app');
  if (app) app.innerHTML = `<div class="state-card state-error" style="margin:2rem"><span class="state-icon">!</span><h3>Unable to open Patient</h3><p>${esc(error.message)}</p><a class="btn btn-primary" href="/public/auth.html?mode=login">Go to Log In</a></div>`;
  console.error(error);
});
