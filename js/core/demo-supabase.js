// In-browser localStorage-backed Supabase shim used ONLY when runtime /api/config
// reports demoMode: true (no Supabase credentials configured in the environment).
import { manilaTodayISO, addDays, parseISODate } from './dom.js';

const DB_KEY = 'reliance-demo-db-v1';
const SESSION_KEY = 'reliance-demo-auth-session';

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function nowISO() {
  return new Date().toISOString();
}

function defaultSystemConfig() {
  return {
    version: 1,
    timezone: 'Asia/Manila',
    operating_days: [1, 2, 3, 4, 5, 6],
    operating_hours: { open: '08:00', close: '17:00' },
    time_slots: [
      { id: 'Morning', label: 'Morning', display: '8:00 AM – 11:00 AM', start_time: '08:00', end_time: '11:00', capacity_per_machine: 1 },
      { id: 'Midday', label: 'Midday', display: '11:00 AM – 2:00 PM', start_time: '11:00', end_time: '14:00', capacity_per_machine: 1 },
      { id: 'Afternoon', label: 'Afternoon', display: '2:00 PM – 5:00 PM', start_time: '14:00', end_time: '17:00', capacity_per_machine: 1 }
    ],
    required_document_types: ["Nephrologist's Endorsement", 'Valid Identification'],
    patients_per_machine_per_day: 3,
    require_staff_machine_assignment: true,
    require_verified_documents_for_confirmation: true,
    max_advance_days: 90,
    min_lead_days: 1,
    allow_same_day: false,
    allow_multiple_open_requests: true,
    max_open_requests: 6
  };
}

function nextOperatingDay(fromISO, offsetDays = 1) {
  let d = addDays(fromISO, offsetDays);
  for (let i = 0; i < 14; i += 1) {
    const parsed = parseISODate(d);
    if (parsed && parsed.getUTCDay() !== 0) return d;
    d = addDays(d, 1);
  }
  return d;
}

function createSeedDatabase() {
  const today = manilaTodayISO();
  const yesterday = addDays(today, -1);
  const lastWeek = addDays(today, -7);
  const tomorrow = nextOperatingDay(today, 1);
  const dayAfter = nextOperatingDay(tomorrow, 1);

  const uPatient1 = '11111111-1111-4111-8111-111111111111';
  const uPatient2 = '22222222-2222-4222-8222-222222222222';
  const uStaff = '33333333-3333-4333-8333-333333333333';
  const uAdmin = '44444444-4444-4444-8444-444444444444';

  const pId1 = 'aaaa1111-1111-4111-8111-111111111111';
  const pId2 = 'aaaa2222-2222-4222-8222-222222222222';
  const sId1 = 'bbbb1111-1111-4111-8111-111111111111';
  const sId2 = 'bbbb2222-2222-4222-8222-222222222222';

  const mId1 = 'cccc1111-1111-4111-8111-111111111111';
  const mId2 = 'cccc2222-2222-4222-8222-222222222222';
  const mId3 = 'cccc3333-3333-4333-8333-333333333333';
  const mId4 = 'cccc4444-4444-4444-8444-444444444444';

  const appt1 = 'dddd1111-1111-4111-8111-111111111111';
  const appt2 = 'dddd2222-2222-4222-8222-222222222222';
  const appt3 = 'dddd3333-3333-4333-8333-333333333333';

  const slot1 = 'eeee1111-1111-4111-8111-111111111111';
  const slot2 = 'eeee2222-2222-4222-8222-222222222222';

  const doc1 = 'ffff1111-1111-4111-8111-111111111111';
  const doc2 = 'ffff2222-2222-4222-8222-222222222222';
  const doc3 = 'ffff3333-3333-4333-8333-333333333333';

  const sess1 = '99991111-1111-4111-8111-111111111111';

  const sampleSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360"><rect width="100%" height="100%" fill="#f5f8fd"/><rect x="24" y="24" width="552" height="312" rx="12" fill="#ffffff" stroke="#cbd5e1"/><text x="48" y="80" font-family="sans-serif" font-size="22" font-weight="bold" fill="#0a4fa0">Reliance Dialysis Center Web</text><text x="48" y="124" font-family="sans-serif" font-size="16" fill="#334155">Verified Sample Clinical Document Preview</text><text x="48" y="164" font-family="sans-serif" font-size="14" fill="#64748b">Mabini, Batangas — Private Document Storage</text></svg>'
  );

  return {
    config: defaultSystemConfig(),
    auth_users: [
      { id: uPatient1, email: 'patient@reliance.local', password: 'Password123!', user_metadata: { full_name: 'Maria Santos' }, created_at: `${lastWeek}T08:00:00Z`, banned_until: null },
      { id: uPatient2, email: 'patient2@reliance.local', password: 'Password123!', user_metadata: { full_name: 'Jose Reyes' }, created_at: `${lastWeek}T09:00:00Z`, banned_until: null },
      { id: uStaff, email: 'staff@reliance.local', password: 'Password123!', user_metadata: { full_name: 'Elena Cruz, RN' }, created_at: `${lastWeek}T07:00:00Z`, banned_until: null },
      { id: uAdmin, email: 'admin@reliance.local', password: 'Password123!', user_metadata: { full_name: 'Dr. Roberto Mendoza' }, created_at: `${lastWeek}T07:00:00Z`, banned_until: null }
    ],
    patients: [
      {
        patient_id: pId1, user_id: uPatient1, email: 'patient@reliance.local', full_name: 'Maria Santos',
        date_of_birth: '1978-05-14', sex: 'Female', sex_other: null,
        address: 'Pulong Niogan, Mabini, Batangas', municipality: 'Mabini', barangay: 'Pulong Niogan',
        municipality_source: 'Patient selected', contact_number: '09171234567',
        account_status: 'Active', profile_completed_at: `${lastWeek}T08:15:00Z`,
        change_history: [], created_at: `${lastWeek}T08:00:00Z`, updated_at: `${lastWeek}T08:15:00Z`
      },
      {
        patient_id: pId2, user_id: uPatient2, email: 'patient2@reliance.local', full_name: 'Jose Reyes',
        date_of_birth: '1969-11-02', sex: 'Male', sex_other: null,
        address: 'Poblacion I, Bauan, Batangas', municipality: 'Bauan', barangay: 'Poblacion I',
        municipality_source: 'Matched from address - staff to confirm', contact_number: '09187654321',
        account_status: 'Active', profile_completed_at: `${lastWeek}T09:15:00Z`,
        change_history: [], created_at: `${lastWeek}T09:00:00Z`, updated_at: `${lastWeek}T09:15:00Z`
      }
    ],
    staff: [
      {
        staff_id: sId1, user_id: uStaff, email: 'staff@reliance.local', full_name: 'Elena Cruz, RN',
        position: 'Dialysis Nurse', role: 'staff', contact_number: '09691613662', account_status: 'Active',
        permissions: { verify_documents: true, manage_appointments: true, manage_machines: true, record_sessions: true, release_records: true },
        last_login_at: `${today}T00:00:00Z`, created_at: `${lastWeek}T07:00:00Z`, updated_at: `${lastWeek}T07:00:00Z`
      },
      {
        staff_id: sId2, user_id: uAdmin, email: 'admin@reliance.local', full_name: 'Dr. Roberto Mendoza',
        position: 'Center Administrator', role: 'super_admin', contact_number: '09691613660', account_status: 'Active',
        permissions: { verify_documents: true, manage_appointments: true, manage_machines: true, record_sessions: true, release_records: true },
        last_login_at: `${today}T00:00:00Z`, created_at: `${lastWeek}T07:00:00Z`, updated_at: `${lastWeek}T07:00:00Z`
      }
    ],
    patient_medical_profiles: [
      {
        medical_profile_id: uuid(), patient_id: pId1, height: 158, weight: 56.5, blood_type: 'O+',
        diagnosis: 'Chronic kidney disease, stage 5 (end-stage kidney disease)',
        recurring_days: ['Monday', 'Thursday'], preferred_time: 'Morning',
        schedule_verified_by: sId1, schedule_verified_at: `${lastWeek}T10:00:00Z`,
        profile_completed_at: `${lastWeek}T08:20:00Z`, created_at: `${lastWeek}T08:20:00Z`, updated_at: `${lastWeek}T10:00:00Z`
      },
      {
        medical_profile_id: uuid(), patient_id: pId2, height: 168, weight: 67, blood_type: 'A+',
        diagnosis: 'Chronic kidney disease, stage 4',
        recurring_days: ['Tuesday', 'Friday'], preferred_time: 'Midday',
        schedule_verified_by: null, schedule_verified_at: null,
        profile_completed_at: `${lastWeek}T09:20:00Z`, created_at: `${lastWeek}T09:20:00Z`, updated_at: `${lastWeek}T09:20:00Z`
      }
    ],
    patient_documents: [
      {
        document_id: doc1, patient_id: pId1, document_type: "Nephrologist's Endorsement",
        file_path: `${uPatient1}/nephrologist-s-endorsement/endorsement.svg`, file_name: 'nephrologist-endorsement.svg',
        file_size: 420, mime_type: 'image/svg+xml', storage_bucket: 'patient-documents',
        uploaded_at: `${lastWeek}T08:30:00Z`, uploaded_by: uPatient1,
        verification_status: 'Verified', reviewed_by: sId1, reviewed_at: `${lastWeek}T10:00:00Z`,
        remarks: 'Verified and complete.', is_released_to_patient: true, is_current: true, version: 1,
        replaces_document_id: null, correction_requested: false, correction_notes: null, is_outdated: false
      },
      {
        document_id: doc2, patient_id: pId1, document_type: 'Valid Identification',
        file_path: `${uPatient1}/valid-identification/valid-id.svg`, file_name: 'patient-valid-id.svg',
        file_size: 420, mime_type: 'image/svg+xml', storage_bucket: 'patient-documents',
        uploaded_at: `${lastWeek}T08:32:00Z`, uploaded_by: uPatient1,
        verification_status: 'Verified', reviewed_by: sId1, reviewed_at: `${lastWeek}T10:02:00Z`,
        remarks: 'ID verified.', is_released_to_patient: true, is_current: true, version: 1,
        replaces_document_id: null, correction_requested: false, correction_notes: null, is_outdated: false
      },
      {
        document_id: doc3, patient_id: pId2, document_type: "Nephrologist's Endorsement",
        file_path: `${uPatient2}/nephrologist-s-endorsement/endorsement.svg`, file_name: 'jose-endorsement.svg',
        file_size: 420, mime_type: 'image/svg+xml', storage_bucket: 'patient-documents',
        uploaded_at: `${yesterday}T14:00:00Z`, uploaded_by: uPatient2,
        verification_status: 'Pending', reviewed_by: null, reviewed_at: null,
        remarks: null, is_released_to_patient: true, is_current: true, version: 1,
        replaces_document_id: null, correction_requested: false, correction_notes: null, is_outdated: false
      }
    ],
    dialysis_machines: [
      { machine_id: mId1, machine_code: 'HD-01', machine_name: 'Dialysis Machine 1', machine_status: 'Available', description: 'Fresenius 4008S hemodialysis unit', maintenance_remarks: null, daily_capacity: 3, is_active: true, created_at: `${lastWeek}T07:00:00Z`, updated_at: `${lastWeek}T07:00:00Z` },
      { machine_id: mId2, machine_code: 'HD-02', machine_name: 'Dialysis Machine 2', machine_status: 'Available', description: 'Fresenius 4008S hemodialysis unit', maintenance_remarks: null, daily_capacity: 3, is_active: true, created_at: `${lastWeek}T07:00:00Z`, updated_at: `${lastWeek}T07:00:00Z` },
      { machine_id: mId3, machine_code: 'HD-03', machine_name: 'Dialysis Machine 3', machine_status: 'Occupied', description: 'Fresenius 4008S hemodialysis unit', maintenance_remarks: null, daily_capacity: 3, is_active: true, created_at: `${lastWeek}T07:00:00Z`, updated_at: `${lastWeek}T07:00:00Z` },
      { machine_id: mId4, machine_code: 'HD-04', machine_name: 'Dialysis Machine 4', machine_status: 'Maintenance', description: 'Backup hemodialysis unit', maintenance_remarks: 'Scheduled filter calibration', daily_capacity: 3, is_active: true, created_at: `${lastWeek}T07:00:00Z`, updated_at: `${lastWeek}T07:00:00Z` }
    ],
    machine_slots: [
      { machine_slot_id: slot1, machine_id: mId1, schedule_date: tomorrow, start_time: '08:00', end_time: '11:00', slot_status: 'Booked', slot_key: 'Morning', slot_label: '8:00 AM – 11:00 AM', appointment_id: appt1, capacity_source: 'Generated' },
      { machine_slot_id: slot2, machine_id: mId1, schedule_date: yesterday, start_time: '08:00', end_time: '11:00', slot_status: 'Completed', slot_key: 'Morning', slot_label: '8:00 AM – 11:00 AM', appointment_id: appt3, capacity_source: 'Generated' }
    ],
    appointments: [
      {
        appointment_id: appt1, patient_id: pId1, machine_slot_id: slot1, processed_by: sId1,
        requested_date: tomorrow, requested_time: 'Morning', requested_start_time: '08:00', requested_end_time: '11:00',
        confirmed_date: tomorrow, confirmed_start_time: '08:00', confirmed_end_time: '11:00',
        appointment_status: 'Confirmed', staff_remarks: 'Confirmed for Morning shift on HD-01.',
        recurrence_group_id: null, is_recurring: false, is_cancelled: false, cancelled_at: null,
        cancellation_reason: null, reschedule_requested: false, reschedule_notes: null,
        attendance_flag: 'Scheduled',
        status_history: [
          { status: 'Pending', event_type: 'Appointment Requested', timestamp: `${yesterday}T09:00:00Z`, remarks: 'Submitted by patient.' },
          { status: 'Confirmed', event_type: 'Confirmed & Machine Assigned', timestamp: `${yesterday}T11:30:00Z`, remarks: 'Assigned to HD-01.' }
        ],
        request_type: 'New', original_details: {}, reschedule_request: {}, cancellation_request: {}, correction_request: {},
        machine_snapshot: { machine_id: mId1, machine_code: 'HD-01', machine_name: 'Dialysis Machine 1' },
        submitted_by: uPatient1, created_at: `${yesterday}T09:00:00Z`, updated_at: `${yesterday}T11:30:00Z`
      },
      {
        appointment_id: appt2, patient_id: pId2, machine_slot_id: null, processed_by: null,
        requested_date: dayAfter, requested_time: 'Midday', requested_start_time: '11:00', requested_end_time: '14:00',
        confirmed_date: null, confirmed_start_time: null, confirmed_end_time: null,
        appointment_status: 'Pending', staff_remarks: null,
        recurrence_group_id: null, is_recurring: false, is_cancelled: false, cancelled_at: null,
        cancellation_reason: null, reschedule_requested: false, reschedule_notes: null,
        attendance_flag: 'Scheduled',
        status_history: [
          { status: 'Pending', event_type: 'Appointment Requested', timestamp: `${yesterday}T14:05:00Z`, remarks: 'Awaiting staff verification.' }
        ],
        request_type: 'New', original_details: {}, reschedule_request: {}, cancellation_request: {}, correction_request: {},
        machine_snapshot: {}, submitted_by: uPatient2, created_at: `${yesterday}T14:05:00Z`, updated_at: `${yesterday}T14:05:00Z`
      },
      {
        appointment_id: appt3, patient_id: pId1, machine_slot_id: slot2, processed_by: sId1,
        requested_date: yesterday, requested_time: 'Morning', requested_start_time: '08:00', requested_end_time: '11:00',
        confirmed_date: yesterday, confirmed_start_time: '08:00', confirmed_end_time: '11:00',
        appointment_status: 'Confirmed', staff_remarks: 'Session completed.',
        recurrence_group_id: null, is_recurring: false, is_cancelled: false, cancelled_at: null,
        cancellation_reason: null, reschedule_requested: false, reschedule_notes: null,
        attendance_flag: 'Attended',
        status_history: [
          { status: 'Pending', event_type: 'Appointment Requested', timestamp: `${lastWeek}T10:00:00Z`, remarks: null },
          { status: 'Confirmed', event_type: 'Confirmed & Machine Assigned', timestamp: `${lastWeek}T12:00:00Z`, remarks: 'Assigned to HD-01.' },
          { status: 'Confirmed', event_type: 'Session Recorded', timestamp: `${yesterday}T11:15:00Z`, remarks: 'Attendance: Attended.' }
        ],
        request_type: 'New', original_details: {}, reschedule_request: {}, cancellation_request: {}, correction_request: {},
        machine_snapshot: { machine_id: mId1, machine_code: 'HD-01', machine_name: 'Dialysis Machine 1' },
        submitted_by: uPatient1, created_at: `${lastWeek}T10:00:00Z`, updated_at: `${yesterday}T11:15:00Z`
      }
    ],
    dialysis_sessions: [
      {
        session_id: sess1, appointment_id: appt3, patient_id: pId1, machine_id: mId1, recorded_by: sId1,
        treatment_date: yesterday, actual_start_time: '08:05', actual_end_time: '11:05',
        pre_dialysis_weight: 57.2, post_dialysis_weight: 55.6,
        blood_pressure_pre: '130/82', blood_pressure_post: '122/78',
        ultrafiltration_volume: 1.6, session_status: 'Completed',
        is_released_to_patient: true, released_at: `${yesterday}T12:00:00Z`, released_by: sId1,
        released_remarks: 'Session stable and well tolerated.',
        patient_visible_notes: 'Completed 3-hour hemodialysis session with stable vitals.',
        treatment_notes: 'No intradialytic hypotension observed.',
        created_at: `${yesterday}T11:15:00Z`, updated_at: `${yesterday}T12:00:00Z`
      }
    ],
    notifications: [
      {
        notification_id: uuid(), recipient_user_id: uPatient1,
        title: 'Appointment Confirmed', message: `Your Morning dialysis session on ${tomorrow} is confirmed on HD-01.`,
        notification_type: 'Appointment', related_appointment_id: appt1, related_document_id: null,
        related_session_id: null, related_patient_id: pId1,
        destination: { panel: 'patient', section: 'book-appointment', appointment_id: appt1 },
        action_label: 'View appointment', is_read: false, read_at: null, created_at: `${yesterday}T11:30:00Z`
      },
      {
        notification_id: uuid(), recipient_user_id: uStaff,
        title: 'New Appointment Request', message: `Jose Reyes requested a Midday session on ${dayAfter}.`,
        notification_type: 'Appointment', related_appointment_id: appt2, related_document_id: null,
        related_session_id: null, related_patient_id: pId2,
        destination: { panel: 'staff', section: 'appointment-management', appointment_id: appt2 },
        action_label: 'Review request', is_read: false, read_at: null, created_at: `${yesterday}T14:05:00Z`
      }
    ],
    audit_logs: [
      {
        audit_id: uuid(), user_id: uStaff, actor_email: 'staff@reliance.local', actor_name: 'Elena Cruz, RN', actor_role: 'staff',
        activity: 'Confirmed Appointment & Assigned Machine', affected_module: 'Appointments', affected_record_id: appt1,
        details: { machine_code: 'HD-01', confirmed_date: tomorrow }, severity: 'Info', created_at: `${yesterday}T11:30:00Z`
      },
      {
        audit_id: uuid(), user_id: uStaff, actor_email: 'staff@reliance.local', actor_name: 'Elena Cruz, RN', actor_role: 'staff',
        activity: 'Recorded Dialysis Session', affected_module: 'Dialysis Sessions', affected_record_id: sess1,
        details: { patient_id: pId1, session_status: 'Completed' }, severity: 'Info', created_at: `${yesterday}T11:15:00Z`
      },
      {
        audit_id: uuid(), user_id: uAdmin, actor_email: 'admin@reliance.local', actor_name: 'Dr. Roberto Mendoza', actor_role: 'super_admin',
        activity: 'System Configuration Initialized', affected_module: 'System Configuration', affected_record_id: 'clinic',
        details: { version: 1 }, severity: 'Info', created_at: `${lastWeek}T07:05:00Z`
      }
    ],
    storage: {
      'patient-documents': {
        [`${uPatient1}/nephrologist-s-endorsement/endorsement.svg`]: sampleSvg,
        [`${uPatient1}/valid-identification/valid-id.svg`]: sampleSvg,
        [`${uPatient2}/nephrologist-s-endorsement/endorsement.svg`]: sampleSvg
      },
      'authorized-medical-files': {}
    }
  };
}

// Add a separate, clearly synthetic dataset to existing preview browsers once.
// This is not a synchronization with Supabase and never modifies existing records.
function ensureAnalyticsSamples(db) {
  if (db.analytics_samples_v1) return false;
  const first = ['Alicia','Benito','Celia','Daniel','Elena','Felix','Gloria','Hector','Isabel','Jose','Karina','Lorenzo','Marina','Nestor','Olivia','Paolo','Rosa','Salvador','Teresa','Victor'];
  const last = ['Amador','Bautista','Castillo','De Leon','Estrada'];
  const slots = [
    { id: 'Morning', start: '08:00', end: '11:00' },
    { id: 'Midday', start: '11:00', end: '14:00' },
    { id: 'Afternoon', start: '14:00', end: '17:00' }
  ];
  const machines = db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
  if (!machines.length) return false;
  let otherCount = 0;
  for (let i = 0; i < 100; i += 1) {
    const patientId = uuid(), userId = uuid(), appointmentId = uuid();
    const name = `${first[i % 20]} ${last[Math.floor(i / 20)]}`;
    const month = Math.floor(i / 25) + 9;
    const position = i % 25;
    // A stable spread of past dates; avoid Sundays and the current day.
    let day = month === 12 ? 1 + (position % 5) : 1 + ((position * 7) % 28);
    let date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (parseISODate(date).getUTCDay() === 0) date = addDays(date, -1);
    const confirmed = month !== 9 && position < 11;
    if (!confirmed) otherCount += 1;
    const cancelled = !confirmed && otherCount > 33;
    const shift = slots[position % slots.length];
    let machineSlot = null;
    if (confirmed) {
      // Find an unused historical machine/time tuple; never overwrite a demo booking.
      const candidates = [];
      for (const machine of machines) for (const candidate of slots) {
        if (!db.machine_slots.some((s) => s.machine_id === machine.machine_id && s.schedule_date === date && s.start_time === candidate.start)) candidates.push([machine, candidate]);
      }
      if (candidates.length) {
        const [machine, candidate] = candidates[position % candidates.length];
        machineSlot = { machine_slot_id: uuid(), machine_id: machine.machine_id, schedule_date: date,
          start_time: candidate.start, end_time: candidate.end, slot_status: 'Booked', slot_key: candidate.id,
          appointment_id: appointmentId, capacity_source: 'Demo sample' };
        db.machine_slots.push(machineSlot);
      }
    }
    const actualConfirmed = confirmed && Boolean(machineSlot);
    const chosen = machineSlot ? slots.find((v) => v.id === machineSlot.slot_key) : shift;
    const timestamp = `${date}T00:00:00Z`;
    db.patients.push({ patient_id: patientId, user_id: userId, email: `reliance-sample-${String(i + 1).padStart(3, '0')}@example.invalid`, full_name: name,
      account_status: 'Active', created_at: timestamp, updated_at: timestamp, synthetic_sample: true });
    db.appointments.push({ appointment_id: appointmentId, patient_id: patientId, submitted_by: userId,
      requested_date: date, requested_time: chosen.id, requested_start_time: chosen.start, requested_end_time: chosen.end,
      confirmed_date: actualConfirmed ? date : null, confirmed_start_time: actualConfirmed ? chosen.start : null, confirmed_end_time: actualConfirmed ? chosen.end : null,
      machine_slot_id: machineSlot?.machine_slot_id || null, appointment_status: actualConfirmed ? 'Confirmed' : 'Pending',
      is_cancelled: cancelled, cancelled_at: cancelled ? timestamp : null, cancelled_by_role: cancelled ? 'patient' : null,
      attendance_flag: cancelled ? 'Cancelled' : 'Scheduled', staff_remarks: 'Synthetic sample; no documents verified.',
      status_history: [{ status: actualConfirmed ? 'Confirmed' : 'Pending', event_type: 'Synthetic sample', timestamp }],
      reschedule_requested: false, cancellation_request: {}, correction_request: {}, created_at: timestamp, updated_at: timestamp,
      synthetic_sample: true });
  }
  db.analytics_samples_v1 = true;
  return true;
}

// Upgrade only untouched synthetic samples; never modify actual demo bookings.
function ensureAnalyticsSampleOutcomes(db) {
  if (!db.analytics_samples_v1 || db.analytics_sample_outcomes_v1) return false;
  const machines = db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
  const shifts = [{ id: 'Morning', start: '08:00', end: '11:00' }, { id: 'Midday', start: '11:00', end: '14:00' }, { id: 'Afternoon', start: '14:00', end: '17:00' }];
  for (const a of db.appointments.filter((row) => row.synthetic_sample && !row.is_cancelled && row.attendance_flag === 'Scheduled')) {
    const hasSession = db.dialysis_sessions.some((session) => session.appointment_id === a.appointment_id);
    if (hasSession) continue;
    if (a.appointment_status === 'Confirmed') {
      const slot = db.machine_slots.find((item) => item.machine_slot_id === a.machine_slot_id && item.appointment_id === a.appointment_id && item.slot_status === 'Booked');
      if (!slot) continue;
      db.dialysis_sessions.push({ session_id: uuid(), appointment_id: a.appointment_id, patient_id: a.patient_id,
        machine_id: slot.machine_id, recorded_by: null, treatment_date: a.confirmed_date,
        actual_start_time: a.confirmed_start_time, actual_end_time: a.confirmed_end_time,
        session_status: 'Completed', is_released_to_patient: false,
        treatment_notes: 'SYNTHETIC SAMPLE: no actual treatment was performed.', created_at: nowISO(), synthetic_sample: true });
      slot.slot_status = 'Completed';
      a.attendance_flag = 'Attended';
    } else if (a.appointment_status === 'Pending' && !a.machine_slot_id) {
      let slot = db.machine_slots.find((item) => item.schedule_date === a.requested_date && item.start_time === a.requested_start_time && item.slot_status === 'Available' && !item.appointment_id && machines.some((m) => m.machine_id === item.machine_id));
      if (!slot) {
        const machine = machines.find((m) => !db.machine_slots.some((item) => item.machine_id === m.machine_id && item.schedule_date === a.requested_date && item.start_time === a.requested_start_time));
        if (machine) {
          const shift = shifts.find((item) => item.id === a.requested_time);
          if (!shift) continue;
          slot = { machine_slot_id: uuid(), machine_id: machine.machine_id, schedule_date: a.requested_date,
            start_time: shift.start, end_time: shift.end, slot_status: 'Available', slot_key: shift.id, capacity_source: 'Demo sample' };
          db.machine_slots.push(slot);
        }
      }
      if (!slot) continue;
      slot.slot_status = 'Booked'; slot.appointment_id = a.appointment_id;
      a.machine_slot_id = slot.machine_slot_id;
      a.appointment_status = 'Confirmed';
      a.confirmed_date = a.requested_date; a.confirmed_start_time = slot.start_time; a.confirmed_end_time = slot.end_time;
      a.attendance_flag = 'No-Show';
    } else continue;
    a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: 'Synthetic sample outcome', timestamp: nowISO(), remarks: 'Sample only; not an actual treatment.' }];
  }
  db.analytics_sample_outcomes_v1 = true;
  return true;
}

// An additional synthetic batch for preview analytics. It is separate from live data.
function ensureAdditionalAnalyticsSamples(originalDb) {
  if (originalDb.analytics_extra_samples_v1) return false;
  // Stage the batch so an unavailable slot cannot leave a partially imported set.
  const db = { ...originalDb, patients: [...originalDb.patients], appointments: [...originalDb.appointments], machine_slots: [...originalDb.machine_slots], dialysis_sessions: [...originalDb.dialysis_sessions] };
  const first = ['Alicia','Benito','Celia','Daniel','Elena','Felix','Gloria','Hector','Isabel','Jose','Karina','Lorenzo','Marina','Nestor','Olivia','Paolo','Rosa','Salvador','Teresa','Victor'];
  const last = ['Flores','Garcia','Hernandez','Ignacio','Jimenez','Lazaro','Mendoza','Navarro','Ocampo','Pascual','Quinto','Rivera','Soriano','Torres'];
  const shifts = [{ id: 'Morning', start: '08:00', end: '11:00' }, { id: 'Midday', start: '11:00', end: '14:00' }, { id: 'Afternoon', start: '14:00', end: '17:00' }];
  const machines = db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
  if (!machines.length) return false;
  const dates = [];
  for (let date = '2026-09-01'; date <= '2026-12-05'; date = addDays(date, 1)) if (parseISODate(date).getUTCDay() !== 0) dates.push(date);
  for (let i = 0; i < 268; i += 1) {
    const patientId = uuid(), userId = uuid(), appointmentId = uuid();
    const kind = i % 3 === 0 ? 'completed' : i % 3 === 1 ? 'missed' : 'cancelled';
    const name = `${first[i % 20]} ${last[Math.floor(i / 20)]}`;
    let date = dates[(i * 29) % dates.length];
    let shift = shifts[i % shifts.length];
    let slot = null;
    if (kind !== 'cancelled') {
      // Try other historical tuples if an existing booking occupies the first choice.
      outer: for (let d = 0; d < dates.length; d += 1) {
        const candidateDate = dates[(i * 29 + d) % dates.length];
        for (const candidate of shifts) for (const machine of machines) {
          if (db.machine_slots.some((entry) => entry.schedule_date === candidateDate && entry.machine_id === machine.machine_id && entry.start_time === candidate.start)) continue;
          date = candidateDate; shift = candidate;
          slot = { machine_slot_id: uuid(), machine_id: machine.machine_id, schedule_date: date, start_time: shift.start, end_time: shift.end,
            slot_status: kind === 'completed' ? 'Completed' : 'Booked', slot_key: shift.id, appointment_id: appointmentId, capacity_source: 'Demo sample' };
          break outer;
        }
      }
      if (!slot) return false;
      db.machine_slots.push(slot);
    }
    const timestamp = `${date}T00:00:00Z`;
    db.patients.push({ patient_id: patientId, user_id: userId, email: `reliance-sample-${String(i + 101).padStart(3, '0')}@example.invalid`, full_name: name,
      account_status: 'Active', created_at: timestamp, updated_at: timestamp, synthetic_sample: true });
    db.appointments.push({ appointment_id: appointmentId, patient_id: patientId, submitted_by: userId,
      requested_date: date, requested_time: shift.id, requested_start_time: shift.start, requested_end_time: shift.end,
      confirmed_date: slot ? date : null, confirmed_start_time: slot ? shift.start : null, confirmed_end_time: slot ? shift.end : null,
      machine_slot_id: slot?.machine_slot_id || null, appointment_status: slot ? 'Confirmed' : 'Pending',
      is_cancelled: kind === 'cancelled', cancelled_at: kind === 'cancelled' ? timestamp : null,
      attendance_flag: kind === 'completed' ? 'Attended' : kind === 'missed' ? 'No-Show' : 'Cancelled',
      staff_remarks: 'SYNTHETIC SAMPLE - not a real patient or treatment; documents not verified.',
      status_history: [{ status: slot ? 'Confirmed' : 'Pending', event_type: 'Synthetic sample outcome', timestamp }],
      reschedule_requested: false, cancellation_request: {}, correction_request: {}, created_at: timestamp, updated_at: timestamp, synthetic_sample: true });
    if (kind === 'completed') db.dialysis_sessions.push({ session_id: uuid(), appointment_id: appointmentId, patient_id: patientId, machine_id: slot.machine_id,
      treatment_date: date, actual_start_time: shift.start, actual_end_time: shift.end, session_status: 'Completed', is_released_to_patient: false,
      treatment_notes: 'SYNTHETIC SAMPLE: no actual treatment was performed.', created_at: timestamp, synthetic_sample: true });
  }
  db.analytics_extra_samples_v1 = true;
  Object.assign(originalDb, db);
  return true;
}

// Upgrade unchanged demo-only no-shows to a varied (but reproducible) distribution.
function varySampleOutcomes(db) {
  if (!db.analytics_extra_samples_v1 || db.analytics_varied_outcomes_v1) return false;
  const patients = new Map(db.patients.filter((p) => p.synthetic_sample).map((p) => [p.patient_id, p]));
  for (const a of db.appointments) {
    const patient = patients.get(a.patient_id);
    const match = patient?.email?.match(/^reliance-sample-(\d{3})@example\.invalid$/);
    if (!a.synthetic_sample || !match || Number(match[1]) < 101 || a.attendance_flag !== 'No-Show' || a.is_cancelled) continue;
    const n = Number(match[1]);
    if (((n * 73 + 19) % 101) >= 48 || db.dialysis_sessions.some((s) => s.appointment_id === a.appointment_id)) continue;
    const slot = db.machine_slots.find((s) => s.machine_slot_id === a.machine_slot_id && s.appointment_id === a.appointment_id && s.slot_status === 'Booked');
    if (!slot) continue;
    db.dialysis_sessions.push({ session_id: uuid(), appointment_id: a.appointment_id, patient_id: a.patient_id, machine_id: slot.machine_id,
      treatment_date: a.confirmed_date, actual_start_time: a.confirmed_start_time, actual_end_time: a.confirmed_end_time,
      session_status: 'Completed', is_released_to_patient: false, treatment_notes: 'SYNTHETIC SAMPLE: no actual treatment was performed.',
      created_at: nowISO(), synthetic_sample: true });
    slot.slot_status = 'Completed'; a.attendance_flag = 'Attended';
    a.status_history = [...(a.status_history || []), { status: 'Confirmed', event_type: 'Synthetic outcome revision', timestamp: nowISO(), remarks: 'Sample only; no actual treatment.' }];
  }
  db.analytics_varied_outcomes_v1 = true;
  return true;
}

// Leave a small number of synthetic requests pending, without touching real bookings.
function ensureSamplePending(db) {
  if (!db.analytics_varied_outcomes_v1 || db.analytics_sample_pending_v1) return false;
  const samplePatients = new Map(db.patients.filter((p) => p.synthetic_sample && /^reliance-sample-\d{3}@example\.invalid$/.test(p.email || '')).map((p) => [p.patient_id, p]));
  const samples = db.appointments.filter((a) => a.synthetic_sample && samplePatients.has(a.patient_id));
  const existing = samples.filter((a) => a.appointment_status === 'Pending' && !a.is_cancelled).length;
  const required = Math.max(0, 18 - existing);
  const candidates = samples.filter((a) => a.appointment_status === 'Confirmed' && a.attendance_flag === 'No-Show' && !a.is_cancelled &&
    !db.dialysis_sessions.some((s) => s.appointment_id === a.appointment_id) &&
    db.machine_slots.some((s) => s.machine_slot_id === a.machine_slot_id && s.appointment_id === a.appointment_id && s.slot_status === 'Booked'));
  candidates.sort((a, b) => {
    const key = (item) => (Number(samplePatients.get(item.patient_id).email.match(/\d{3}/)[0]) * 73 + 19) % 367;
    return key(a) - key(b);
  });
  if (candidates.length < required) return false;
  for (const a of candidates.slice(0, required)) {
    const slot = db.machine_slots.find((s) => s.machine_slot_id === a.machine_slot_id);
    slot.slot_status = 'Available'; slot.appointment_id = null;
    a.appointment_status = 'Pending'; a.attendance_flag = 'Scheduled';
    a.attendance_recorded_by = null; a.attendance_recorded_at = null;
    a.confirmed_date = null; a.confirmed_start_time = null; a.confirmed_end_time = null;
    a.machine_slot_id = null; a.machine_snapshot = {};
    a.status_history = [...(a.status_history || []), { status: 'Pending', event_type: 'Synthetic sample revision', timestamp: nowISO(), remarks: 'Fictional sample changed to pending; no actual appointment.' }];
  }
  db.analytics_sample_pending_v1 = true;
  return true;
}

function loadDb() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.patients) && Array.isArray(parsed.staff)) {
        const added = ensureAnalyticsSamples(parsed);
        const upgraded = ensureAnalyticsSampleOutcomes(parsed);
        const additional = ensureAdditionalAnalyticsSamples(parsed);
        const varied = varySampleOutcomes(parsed);
        const pending = ensureSamplePending(parsed);
        if (added || upgraded || additional || varied || pending) saveDb(parsed);
        return parsed;
      }
    }
  } catch { /* reseed */ }
  const seeded = createSeedDatabase();
  ensureAnalyticsSamples(seeded);
  ensureAnalyticsSampleOutcomes(seeded);
  ensureAdditionalAnalyticsSamples(seeded);
  varySampleOutcomes(seeded);
  ensureSamplePending(seeded);
  saveDb(seeded);
  return seeded;
}

function saveDb(db) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* quota fallback */ }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* ignore */ }
}

function isodateRange(start, end) {
  const out = [];
  let cur = start;
  for (let i = 0; i < 125 && cur <= end; i += 1) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

function isoWeekday(iso) {
  const d = parseISODate(iso);
  if (!d) return 7;
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

function weekdayName(iso) {
  const d = parseISODate(iso);
  if (!d) return '';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(d);
}

function ensureSlotsInDb(db, startDate, endDate) {
  const cfg = db.config;
  const days = cfg.operating_days || [1, 2, 3, 4, 5, 6];
  const slots = cfg.time_slots || [];
  const activeMachines = db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
  let created = 0;
  for (const day of isodateRange(startDate, endDate)) {
    if (!days.includes(isoWeekday(day))) continue;
    for (const machine of activeMachines) {
      for (const slot of slots) {
        const exists = db.machine_slots.some((ms) => ms.machine_id === machine.machine_id && ms.schedule_date === day && ms.slot_key === slot.id && ms.slot_status !== 'Cancelled');
        if (!exists) {
          db.machine_slots.push({
            machine_slot_id: uuid(),
            machine_id: machine.machine_id,
            schedule_date: day,
            start_time: slot.start_time,
            end_time: slot.end_time,
            slot_status: 'Available',
            slot_key: slot.id,
            slot_label: slot.display || slot.label,
            appointment_id: null,
            capacity_source: 'Generated',
            created_at: nowISO(),
            updated_at: nowISO()
          });
          created += 1;
        }
      }
    }
  }
  return created;
}

function getActorContext(db, user) {
  if (!user) return { user: null, role: null, staff: null, patient: null };
  const staff = db.staff.find((s) => s.user_id === user.id && s.account_status === 'Active') || null;
  const patient = db.patients.find((p) => p.user_id === user.id && p.account_status === 'Active') || null;
  const role = staff ? staff.role : (patient ? 'patient' : null);
  return {
    user, role, staff, patient,
    email: user.email,
    name: staff?.full_name || patient?.full_name || user.email
  };
}

function addAudit(db, actor, { activity, module, recordId = null, details = {}, severity = 'Info' }) {
  db.audit_logs.unshift({
    audit_id: uuid(),
    user_id: actor.user?.id || null,
    actor_email: actor.email || null,
    actor_name: actor.name || 'System',
    actor_role: actor.role || 'system',
    activity,
    affected_module: module,
    affected_record_id: recordId ? String(recordId) : null,
    details,
    severity,
    created_at: nowISO()
  });
}

function addNotification(db, recipientUserId, payload) {
  if (!recipientUserId) return;
  db.notifications.unshift({
    notification_id: uuid(),
    recipient_user_id: recipientUserId,
    title: payload.title,
    message: payload.message,
    notification_type: payload.notification_type || 'System',
    related_appointment_id: payload.related_appointment_id || null,
    related_document_id: payload.related_document_id || null,
    related_session_id: payload.related_session_id || null,
    related_patient_id: payload.related_patient_id || null,
    destination: payload.destination || {},
    action_label: payload.action_label || 'Open record',
    is_read: false,
    read_at: null,
    created_at: nowISO()
  });
}

function notifyAllStaff(db, payload) {
  for (const s of db.staff) {
    if (s.account_status === 'Active' && s.role === 'staff') addNotification(db, s.user_id, payload);
  }
}

function dateMatch(iso, from, to, month, year) {
  if (!iso) return false;
  const d = String(iso).slice(0, 10);
  if (month || year) {
    const m = Number(d.slice(5, 7));
    const y = Number(d.slice(0, 4));
    if (month && m !== Number(month)) return false;
    if (year && y !== Number(year)) return false;
    return true;
  }
  return (!from || d >= from) && (!to || d <= to);
}

function ageGroup(dob, today) {
  if (!dob) return 'Not recorded';
  const y = Number(today.slice(0, 4)) - Number(dob.slice(0, 4));
  const mDiff = Number(today.slice(5, 7)) - Number(dob.slice(5, 7));
  const dDiff = Number(today.slice(8, 10)) - Number(dob.slice(8, 10));
  const age = (mDiff < 0 || (mDiff === 0 && dDiff < 0)) ? y - 1 : y;
  if (age < 18) return '0-17';
  if (age < 40) return '18-39';
  if (age < 60) return '40-59';
  return '60+';
}

function periodKey(iso, gran) {
  const d = String(iso || '').slice(0, 10);
  if (!d) return '';
  if (gran === 'monthly') return `${d.slice(0, 7)}-01`;
  if (gran === 'weekly') {
    const dt = parseISODate(d);
    const day = dt.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    return addDays(d, diff);
  }
  return d;
}

class QueryBuilder {
  constructor(table) {
    this.table = table;
    this.op = 'select';
    this.opts = {};
    this.payload = null;
    this.upsertOpts = {};
    this.filters = [];
    this.orders = [];
    this.limitCount = null;
    this.mode = 'many';
  }

  select(_cols = '*', opts = {}) {
    if (this.op === 'select') this.opts = opts || {};
    return this;
  }

  insert(rows) {
    this.op = 'insert';
    this.payload = rows;
    return this;
  }

  update(patch) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }

  upsert(rows, opts = {}) {
    this.op = 'upsert';
    this.payload = rows;
    this.upsertOpts = opts || {};
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col, val) { this.filters.push((r) => r[col] === val); return this; }
  neq(col, val) { this.filters.push((r) => r[col] !== val); return this; }
  in(col, vals) { this.filters.push((r) => vals.includes(r[col])); return this; }
  gte(col, val) { this.filters.push((r) => String(r[col] ?? '') >= String(val)); return this; }
  lte(col, val) { this.filters.push((r) => String(r[col] ?? '') <= String(val)); return this; }
  is(col, val) { this.filters.push((r) => (val === null ? r[col] == null : r[col] === val)); return this; }

  order(col, { ascending = true } = {}) {
    this.orders.push({ col, ascending });
    return this;
  }

  limit(n) {
    this.limitCount = n;
    return this;
  }

  single() { this.mode = 'single'; return this; }
  maybeSingle() { this.mode = 'maybeSingle'; return this; }

  _execute() {
    const db = loadDb();
    const rows = db[this.table];
    if (!Array.isArray(rows)) {
      return { data: null, error: { message: `Unknown table: ${this.table}` } };
    }

    const match = (r) => this.filters.every((fn) => fn(r));

    if (this.op === 'select') {
      let out = rows.filter(match).map((r) => ({ ...r }));
      for (const ord of [...this.orders].reverse()) {
        out.sort((a, b) => {
          const av = a[ord.col] ?? '';
          const bv = b[ord.col] ?? '';
          const cmp = String(av).localeCompare(String(bv));
          return ord.ascending ? cmp : -cmp;
        });
      }
      const total = out.length;
      if (this.limitCount !== null) out = out.slice(0, this.limitCount);
      if (this.opts?.head && this.opts?.count === 'exact') {
        return { data: null, count: total, error: null };
      }
      if (this.mode === 'single') {
        if (!out.length) return { data: null, error: { message: 'Record not found.' } };
        return { data: out[0], error: null };
      }
      if (this.mode === 'maybeSingle') {
        return { data: out[0] ?? null, error: null };
      }
      return { data: out, count: this.opts?.count === 'exact' ? total : undefined, error: null };
    }

    if (this.op === 'insert') {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = list.map((item) => ({ ...item, created_at: item.created_at || nowISO(), updated_at: nowISO() }));
      rows.push(...inserted);
      saveDb(db);
      return { data: inserted, error: null };
    }

    if (this.op === 'update') {
      const updated = [];
      for (let i = 0; i < rows.length; i += 1) {
        if (match(rows[i])) {
          rows[i] = { ...rows[i], ...this.payload, updated_at: nowISO() };
          updated.push({ ...rows[i] });
        }
      }
      saveDb(db);
      return { data: this.mode === 'single' ? (updated[0] ?? null) : updated, error: null };
    }

    if (this.op === 'upsert') {
      const conflictKey = this.upsertOpts.onConflict;
      const list = Array.isArray(this.payload) ? this.payload : [this.payload];
      const saved = [];
      for (const item of list) {
        const idx = conflictKey ? rows.findIndex((r) => r[conflictKey] === item[conflictKey]) : -1;
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...item, updated_at: nowISO() };
          saved.push({ ...rows[idx] });
        } else {
          const rec = {
            ...(this.table === 'patient_medical_profiles' ? { medical_profile_id: uuid(), recurring_days: [] } : {}),
            ...item,
            created_at: item.created_at || nowISO(),
            updated_at: nowISO()
          };
          rows.push(rec);
          saved.push({ ...rec });
        }
      }
      saveDb(db);
      return { data: saved, error: null };
    }

    if (this.op === 'delete') {
      const remaining = rows.filter((r) => !match(r));
      db[this.table] = remaining;
      saveDb(db);
      return { data: [], error: null };
    }

    return { data: null, error: { message: 'Unsupported query operation.' } };
  }

  then(resolve, reject) {
    try {
      return Promise.resolve(this._execute()).then(resolve, reject);
    } catch (err) {
      return Promise.reject(err).then(resolve, reject);
    }
  }
}

export function createDemoSupabaseClient() {
  const listeners = new Set();
  const emitAuth = (event, session) => {
    for (const cb of listeners) {
      try { cb(event, session); } catch { /* ignore */ }
    }
  };

  return {
    auth: {
      async getSession() {
        return { data: { session: loadSession() }, error: null };
      },
      async getUser() {
        const session = loadSession();
        return { data: { user: session?.user ?? null }, error: null };
      },
      onAuthStateChange(cb) {
        listeners.add(cb);
        return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
      },
      async signInWithPassword({ email, password }) {
        const db = loadDb();
        const norm = String(email || '').trim().toLowerCase();
        const user = db.auth_users.find((u) => u.email === norm);
        if (!user || user.password !== password) {
          return { data: { user: null, session: null }, error: { message: 'Invalid login credentials.' } };
        }
        if (user.banned_until) {
          return { data: { user: null, session: null }, error: { message: 'This account is inactive. Contact the administrator.' } };
        }
        const safeUser = { id: user.id, email: user.email, user_metadata: user.user_metadata || {} };
        const session = { access_token: `demo-${uuid()}`, user: safeUser };
        saveSession(session);
        emitAuth('SIGNED_IN', session);
        return { data: { user: safeUser, session }, error: null };
      },
      async signUp({ email, password, options = {} }) {
        const db = loadDb();
        const norm = String(email || '').trim().toLowerCase();
        if (db.auth_users.some((u) => u.email === norm)) {
          return { data: { user: null, session: null }, error: { message: 'An account with this email already exists.' } };
        }
        const userId = uuid();
        const meta = options.data || {};
        const authUser = {
          id: userId, email: norm, password,
          user_metadata: meta, created_at: nowISO(), banned_until: null
        };
        db.auth_users.push(authUser);
        const personal = meta.personal_profile || {};
        db.patients.push({
          patient_id: uuid(),
          user_id: userId,
          email: norm,
          full_name: meta.full_name || personal.full_name || norm.split('@')[0],
          date_of_birth: personal.date_of_birth || null,
          sex: personal.sex || null,
          sex_other: null,
          address: personal.address || null,
          municipality: personal.municipality || null,
          barangay: personal.barangay || null,
          municipality_source: 'Patient selected',
          contact_number: personal.contact_number || null,
          account_status: 'Active',
          profile_completed_at: null,
          change_history: [],
          created_at: nowISO(),
          updated_at: nowISO()
        });
        addAudit(db, { user: authUser, email: norm, name: authUser.user_metadata.full_name, role: 'patient' }, {
          activity: 'Patient Account Registered', module: 'Patients', recordId: userId, severity: 'Info'
        });
        saveDb(db);
        const safeUser = { id: userId, email: norm, user_metadata: meta };
        const session = { access_token: `demo-${uuid()}`, user: safeUser };
        saveSession(session);
        emitAuth('SIGNED_IN', session);
        return { data: { user: safeUser, session }, error: null };
      },
      async signInWithGoogleAccount({ email, fullName = '', personal = null }) {
        const db = loadDb();
        const norm = String(email || '').trim().toLowerCase();
        if (!norm) {
          return { data: { user: null, session: null, created: false }, error: { message: 'Google account did not return an email address.' } };
        }
        let user = db.auth_users.find((u) => u.email === norm);
        let created = false;
        if (user) {
          if (user.banned_until) {
            return { data: { user: null, session: null, created: false }, error: { message: 'This account is inactive. Contact the administrator.' } };
          }
          if (personal && typeof personal === 'object') {
            user.user_metadata = { ...(user.user_metadata || {}), personal_profile: personal };
          }
          addAudit(db, { user, email: norm, name: user.user_metadata?.full_name || fullName || norm, role: 'user' }, {
            activity: 'Signed In with Google', module: 'Authentication', recordId: user.id, severity: 'Info'
          });
        } else {
          created = true;
          const userId = uuid();
          const pData = personal && typeof personal === 'object' ? personal : {};
          const resolvedName = (fullName || pData.full_name || norm.split('@')[0]).trim();
          const meta = {
            full_name: resolvedName,
            intended_role: 'patient',
            provider: 'google',
            ...(personal ? { personal_profile: pData } : {})
          };
          user = {
            id: userId,
            email: norm,
            password: null,
            user_metadata: meta,
            created_at: nowISO(),
            banned_until: null
          };
          db.auth_users.push(user);
          db.patients.push({
            patient_id: uuid(),
            user_id: userId,
            email: norm,
            full_name: resolvedName,
            date_of_birth: pData.date_of_birth || null,
            sex: pData.sex || null,
            sex_other: pData.sex_other || null,
            address: pData.address || null,
            municipality: pData.municipality || null,
            barangay: pData.barangay || null,
            municipality_source: 'Patient selected',
            contact_number: pData.contact_number || null,
            account_status: 'Active',
            profile_completed_at: null,
            change_history: [],
            created_at: nowISO(),
            updated_at: nowISO()
          });
          addAudit(db, { user, email: norm, name: resolvedName, role: 'patient' }, {
            activity: 'Patient Account Registered via Google', module: 'Patients', recordId: userId, severity: 'Info'
          });
        }
        saveDb(db);
        const safeUser = { id: user.id, email: user.email, user_metadata: user.user_metadata || {} };
        const session = { access_token: `demo-${uuid()}`, user: safeUser };
        saveSession(session);
        emitAuth('SIGNED_IN', session);
        return { data: { user: safeUser, session, created }, error: null };
      },
      async resetPasswordForEmail() {
        return { data: {}, error: null };
      },
      async updateUser({ password }) {
        const session = loadSession();
        if (!session?.user) return { data: null, error: { message: 'Not authenticated.' } };
        const db = loadDb();
        const u = db.auth_users.find((x) => x.id === session.user.id);
        if (u && password) u.password = password;
        saveDb(db);
        return { data: { user: session.user }, error: null };
      },
      async signOut() {
        saveSession(null);
        emitAuth('SIGNED_OUT', null);
        return { error: null };
      }
    },

    from(table) {
      return new QueryBuilder(table);
    },

    storage: {
      from(bucket) {
        return {
          async upload(path, file) {
            const db = loadDb();
            db.storage[bucket] = db.storage[bucket] || {};
            const dataUrl = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('Failed to read file.'));
              reader.readAsDataURL(file);
            });
            db.storage[bucket][path] = dataUrl;
            saveDb(db);
            return { data: { path }, error: null };
          },
          async createSignedUrl(path) {
            const db = loadDb();
            const stored = db.storage?.[bucket]?.[path];
            if (!stored) return { data: null, error: { message: 'File not found in storage.' } };
            return { data: { signedUrl: stored }, error: null };
          },
          async remove(paths) {
            const db = loadDb();
            for (const p of paths || []) delete db.storage?.[bucket]?.[p];
            saveDb(db);
            return { data: [], error: null };
          }
        };
      }
    },

    functions: {
      async invoke(name, { body = {} } = {}) {
        if (name !== 'admin-accounts') return { data: null, error: { message: `Unknown function: ${name}` } };
        const db = loadDb();
        const session = loadSession();
        const actor = getActorContext(db, session?.user);
        if (actor.role !== 'super_admin') {
          return { data: null, error: { message: 'Unauthorized: active Administrator required.' } };
        }
        const action = body.action;

        if (action === 'list_users') {
          const users = db.auth_users.map((u) => {
            const st = db.staff.find((s) => s.user_id === u.id);
            const pt = db.patients.find((p) => p.user_id === u.id);
            return {
              user_id: u.id,
              email: u.email,
              full_name: st?.full_name || pt?.full_name || u.user_metadata?.full_name || u.email,
              role: st && st.account_status === 'Active' ? st.role : (pt ? 'patient' : (st?.role || 'patient')),
              account_status: st ? st.account_status : (pt?.account_status || 'Active'),
              contact_number: st?.contact_number || pt?.contact_number || null,
              patient_id: pt?.patient_id || null,
              staff_id: st?.staff_id || null,
              position: st?.position || null,
              permissions: st?.permissions || null,
              registration_date: u.created_at
            };
          });
          return { data: { users }, error: null };
        }

        if (action === 'create_staff') {
          const email = String(body.email || '').trim().toLowerCase();
          if (db.auth_users.some((u) => u.email === email)) {
            return { data: { error: 'An account with this email already exists.' }, error: null };
          }
          const userId = uuid();
          const staffId = uuid();
          db.auth_users.push({
            id: userId, email, password: body.password || 'Password123!',
            user_metadata: { full_name: body.full_name }, created_at: nowISO(), banned_until: null
          });
          db.staff.push({
            staff_id: staffId, user_id: userId, email,
            full_name: body.full_name, position: body.position || 'Dialysis Nurse',
            role: body.role || 'staff', contact_number: body.contact_number || null,
            account_status: 'Active', permissions: body.permissions || {},
            created_by: actor.user.id, created_at: nowISO(), updated_at: nowISO()
          });
          addAudit(db, actor, { activity: 'Created Staff Account', module: 'User Management', recordId: userId, details: { email, role: body.role }, severity: 'Warning' });
          saveDb(db);
          return { data: { success: true, user_id: userId, staff_id: staffId }, error: null };
        }

        if (action === 'set_status') {
          if (body.user_id === actor.user.id && body.status === 'Inactive') {
            return { data: { error: 'You cannot deactivate your own active Administrator account.' }, error: null };
          }
          const u = db.auth_users.find((x) => x.id === body.user_id);
          if (u) u.banned_until = body.status === 'Inactive' ? '2099-01-01T00:00:00Z' : null;
          for (const p of db.patients) if (p.user_id === body.user_id) p.account_status = body.status;
          for (const s of db.staff) if (s.user_id === body.user_id) s.account_status = body.status;
          addAudit(db, actor, { activity: body.status === 'Active' ? 'Account Activated' : 'Account Deactivated', module: 'User Management', recordId: body.user_id, severity: 'Warning' });
          saveDb(db);
          return { data: { success: true }, error: null };
        }

        if (action === 'update_staff') {
          const st = db.staff.find((s) => s.staff_id === body.staff_id);
          if (!st) return { data: { error: 'Staff record not found.' }, error: null };
          if (st.user_id === actor.user.id && (body.role !== st.role || body.account_status !== st.account_status)) {
            return { data: { error: 'You cannot change your own role, status or privileges.' }, error: null };
          }
          Object.assign(st, {
            full_name: body.full_name, position: body.position, contact_number: body.contact_number,
            role: body.role, account_status: body.account_status, permissions: body.permissions, updated_at: nowISO()
          });
          addAudit(db, actor, { activity: 'Updated Staff Record', module: 'Staff Management', recordId: st.staff_id, severity: 'Warning' });
          saveDb(db);
          return { data: { success: true }, error: null };
        }

        if (action === 'set_role') {
          if (body.user_id === actor.user.id && body.role !== 'super_admin') {
            return { data: { error: 'You cannot demote your own active Administrator account.' }, error: null };
          }
          const u = db.auth_users.find((x) => x.id === body.user_id);
          if (!u) return { data: { error: 'User not found.' }, error: null };
          const pt = db.patients.find((p) => p.user_id === body.user_id);
          const st = db.staff.find((s) => s.user_id === body.user_id);
          if (['staff', 'super_admin'].includes(body.role)) {
            if (pt) pt.account_status = 'Inactive';
            if (st) {
              st.role = body.role;
              st.position = body.position || st.position;
              st.account_status = 'Active';
            } else {
              db.staff.push({
                staff_id: uuid(), user_id: u.id, email: u.email,
                full_name: pt?.full_name || u.user_metadata?.full_name || u.email,
                position: body.position || 'Dialysis Nurse', role: body.role,
                contact_number: pt?.contact_number || null, account_status: 'Active',
                permissions: { verify_documents: true, manage_appointments: true, manage_machines: true, record_sessions: true, release_records: true },
                created_at: nowISO(), updated_at: nowISO()
              });
            }
          } else {
            if (st) st.account_status = 'Inactive';
            if (pt) pt.account_status = 'Active';
            else db.patients.push({
              patient_id: uuid(), user_id: u.id, email: u.email,
              full_name: st?.full_name || u.user_metadata?.full_name || u.email,
              account_status: 'Active', created_at: nowISO(), updated_at: nowISO()
            });
          }
          addAudit(db, actor, { activity: 'Updated User Authorized Role', module: 'User Management', recordId: body.user_id, details: { new_role: body.role }, severity: 'Warning' });
          saveDb(db);
          return { data: { success: true }, error: null };
        }

        return { data: { error: `Unsupported action: ${action}` }, error: null };
      }
    },

    async rpc(name, args = {}) {
      const db = loadDb();
      const session = loadSession();
      const actor = getActorContext(db, session?.user);
      const today = manilaTodayISO();

      const err = (message) => ({ data: null, error: { message } });
      const ok = (data) => ({ data, error: null });

      switch (name) {
        case 'get_system_config':
          return ok(db.config);

        case 'update_system_config': {
          if (actor.role !== 'super_admin') return err('Unauthorized: active Administrator required.');
          const next = { ...db.config, ...(args.p_config || {}), version: (db.config.version || 1) + 1, updated_at: nowISO() };
          db.config = next;
          addAudit(db, actor, { activity: 'System Configuration Updated', module: 'System Configuration', recordId: 'clinic', details: next, severity: 'Warning' });
          saveDb(db);
          return ok(next);
        }

        case 'ensure_capacity_slots': {
          const created = ensureSlotsInDb(db, args.p_start_date, args.p_end_date);
          saveDb(db);
          return ok(created);
        }

        case 'get_schedule_availability': {
          const cfg = db.config;
          const days = cfg.operating_days || [1, 2, 3, 4, 5, 6];
          const minLead = Number(cfg.min_lead_days ?? 1);
          const maxAdv = Number(cfg.max_advance_days ?? 90);
          const allowSameDay = Boolean(cfg.allow_same_day);
          const minAllowed = addDays(today, Math.max(minLead, 0));
          const maxAllowed = addDays(today, maxAdv);
          const activeMachines = db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
          const activeIds = new Set(activeMachines.map((m) => m.machine_id));

          const dates = isodateRange(args.p_start_date, args.p_end_date).map((d) => {
            const isOpDay = days.includes(isoWeekday(d));
            const dateValid = d >= minAllowed && (d > today || (minLead === 0 && allowSameDay)) && d <= maxAllowed && isOpDay;
            const slots = (cfg.time_slots || []).map((sl) => {
              const matching = db.machine_slots.filter((ms) => ms.schedule_date === d && ms.slot_key === sl.id && ms.slot_status !== 'Cancelled' && activeIds.has(ms.machine_id));
              const total = matching.length;
              const booked = matching.filter((ms) => ['Booked', 'Reserved', 'Completed'].includes(ms.slot_status)).length;
              const blocked = matching.filter((ms) => ms.slot_status === 'Maintenance').length;
              const pending = db.appointments.filter((a) => a.requested_date === d && a.requested_time === sl.id && !a.machine_slot_id && !a.is_cancelled && ['Pending', 'Under Review', 'Confirmed'].includes(a.appointment_status)).length;
              const available = Math.max(total - booked - blocked - pending, 0);
              return {
                slot_id: sl.id, label: sl.label, display: sl.display,
                start_time: sl.start_time, end_time: sl.end_time,
                total, booked, blocked, pending, available,
                enabled: dateValid && available > 0
              };
            });
            return {
              date: d,
              operating_day: isOpDay,
              slots,
              available: slots.reduce((s, x) => s + x.available, 0)
            };
          });
          return ok({ config: cfg, active_machines: activeMachines.length, timezone: 'Asia/Manila', generated_at: nowISO(), dates });
        }

        case 'get_machine_availability': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized: staff access required.');
          const rows = [];
          for (const m of db.dialysis_machines.filter((x) => x.is_active)) {
            const mSlots = db.machine_slots.filter((ms) => ms.machine_id === m.machine_id && ms.schedule_date >= args.p_start_date && ms.schedule_date <= args.p_end_date);
            for (const ms of mSlots) {
              rows.push({
                machine_id: m.machine_id, machine_code: m.machine_code, machine_name: m.machine_name,
                machine_status: m.machine_status, schedule_date: ms.schedule_date, slot_key: ms.slot_key,
                slot_label: ms.slot_label, start_time: ms.start_time, end_time: ms.end_time,
                slot_status: ms.slot_status, appointment_id: ms.appointment_id,
                available: ms.slot_status === 'Available' ? 1 : 0, total: 1
              });
            }
          }
          return ok({ machines: rows, config: db.config });
        }

        case 'create_appointment_request': {
          if (!actor.patient) return err('Active patient record required.');
          const slot = (db.config.time_slots || []).find((s) => s.id === args.p_requested_time);
          const patient = actor.patient;
          const profile = db.patient_medical_profiles.find((p) => p.patient_id === patient.patient_id);
          if (!patient.full_name || !patient.date_of_birth || !patient.sex || !patient.address || !patient.municipality || !patient.contact_number || !profile?.height || !profile?.weight || !profile?.blood_type || !profile?.diagnosis) return err('Complete your personal and medical profile before booking.');
          const missing = (db.config.required_document_types || []).filter((type) => !db.patient_documents.some((d) => d.patient_id === patient.patient_id && d.document_type === type && d.is_current !== false && !d.is_outdated && !d.correction_requested && ['Pending', 'Verified'].includes(d.verification_status)));
          if (missing.length) return err(`Submit the required documents before booking: ${missing.join(', ')}.`);
          const date = args.p_requested_date;
          const diff = parseISODate(date) && Math.round((parseISODate(date) - parseISODate(today)) / 86400000);
          if (!slot || !Number.isFinite(diff) || diff < (db.config.allow_same_day ? 0 : (db.config.min_lead_days ?? 1)) || diff > (db.config.max_advance_days ?? 90) || !(db.config.operating_days || []).includes(isoWeekday(date))) return err('Select an available date and time.');
          if (db.appointments.some((a) => a.patient_id === patient.patient_id && a.requested_date === date && a.requested_time === slot.id && !a.is_cancelled && ['Pending', 'Under Review', 'Confirmed'].includes(a.appointment_status))) return err('You already have an active appointment request for this date and time.');
          ensureSlotsInDb(db, date, date);
          const free = db.machine_slots.filter((ms) => ms.schedule_date === date && ms.slot_key === slot.id && ms.slot_status === 'Available' && db.dialysis_machines.some((m) => m.machine_id === ms.machine_id && m.is_active && ['Available', 'Occupied'].includes(m.machine_status))).length;
          const pending = db.appointments.filter((a) => a.requested_date === date && a.requested_time === slot.id && !a.machine_slot_id && !a.is_cancelled && ['Pending', 'Under Review', 'Confirmed'].includes(a.appointment_status)).length;
          if (free - pending <= 0) return err('The selected date and time no longer have available capacity.');
          const id = uuid();
          const appt = {
            appointment_id: id,
            patient_id: actor.patient.patient_id,
            machine_slot_id: null,
            processed_by: null,
            requested_date: args.p_requested_date,
            requested_time: args.p_requested_time,
            requested_start_time: slot?.start_time || null,
            requested_end_time: slot?.end_time || null,
            confirmed_date: null, confirmed_start_time: null, confirmed_end_time: null,
            appointment_status: 'Pending',
            staff_remarks: args.p_notes || null,
            recurrence_group_id: null, is_recurring: false, is_cancelled: false,
            cancelled_at: null, cancellation_reason: null, reschedule_requested: false, reschedule_notes: null,
            attendance_flag: 'Scheduled',
            status_history: [{ status: 'Pending', event_type: 'Appointment Requested', timestamp: nowISO(), remarks: 'Submitted by patient.' }],
            request_type: 'New', original_details: {}, reschedule_request: {}, cancellation_request: {}, correction_request: {},
            machine_snapshot: {}, submitted_by: actor.user.id, created_at: nowISO(), updated_at: nowISO()
          };
          db.appointments.unshift(appt);
          notifyAllStaff(db, {
            title: 'New Appointment Request',
            message: `${actor.patient.full_name} requested ${args.p_requested_date} (${args.p_requested_time}).`,
            notification_type: 'Appointment', related_appointment_id: id, related_patient_id: actor.patient.patient_id,
            destination: { panel: 'staff', section: 'appointment-management', appointment_id: id }, action_label: 'Review request'
          });
          addAudit(db, actor, { activity: 'Appointment Requested', module: 'Appointments', recordId: id, severity: 'Info' });
          saveDb(db);
          return ok(appt);
        }

        case 'get_appointment_detail': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          const p = db.patients.find((x) => x.patient_id === a.patient_id) || {};
          const m = db.patient_medical_profiles.find((x) => x.patient_id === a.patient_id) || {};
          const docs = db.patient_documents.filter((d) => d.patient_id === a.patient_id && d.is_current !== false).map((d) => ({
            ...d, reviewer_name: db.staff.find((s) => s.staff_id === d.reviewed_by)?.full_name || '—'
          }));
          const ms = a.machine_slot_id ? db.machine_slots.find((s) => s.machine_slot_id === a.machine_slot_id) : null;
          const mach = ms ? db.dialysis_machines.find((mm) => mm.machine_id === ms.machine_id) : null;
          return ok({
            appointment: a,
            patient: p,
            medical_profile: m,
            documents: docs,
            machine: ms && mach ? { machine_slot_id: ms.machine_slot_id, machine_id: mach.machine_id, machine_code: mach.machine_code, machine_name: mach.machine_name, slot_status: ms.slot_status, schedule_date: ms.schedule_date, start_time: ms.start_time, end_time: ms.end_time } : {},
            processed_by_name: db.staff.find((s) => s.staff_id === a.processed_by)?.full_name || '—',
            config: db.config
          });
        }

        case 'change_request_date': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          const slot = (db.config.time_slots || []).find((s) => s.id === args.p_new_time);
          a.requested_date = args.p_new_date;
          a.requested_time = args.p_new_time;
          a.requested_start_time = slot?.start_time || null;
          a.requested_end_time = slot?.end_time || null;
          a.updated_at = nowISO();
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: 'Date Changed', timestamp: nowISO(), remarks: `Changed to ${args.p_new_date} (${args.p_new_time}).` }];
          saveDb(db);
          return ok(a);
        }

        case 'request_reschedule': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          a.reschedule_requested = true;
          a.reschedule_request = { status: 'Pending', new_date: args.p_new_date, new_time: args.p_new_time, reason: args.p_reason || null, requested_at: nowISO() };
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: 'Reschedule Requested', timestamp: nowISO(), remarks: `${args.p_new_date} (${args.p_new_time})` }];
          a.updated_at = nowISO();
          saveDb(db);
          return ok(a);
        }

        case 'request_cancellation': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id && x.patient_id === actor.patient?.patient_id);
          if (!a) return err('Appointment not found.');
          if (a.is_cancelled) return err('This appointment is already cancelled.');
          if (!['Pending', 'Under Review', 'Confirmed'].includes(a.appointment_status) || (a.confirmed_date || a.requested_date) < today || (a.attendance_flag || 'Scheduled') !== 'Scheduled' || db.dialysis_sessions.some((session) => session.appointment_id === a.appointment_id)) return err('This appointment cannot be cancelled online. Please contact the clinic.');
          const reason = String(args.p_reason || '').trim() || null;
          const original = { requested_date: a.requested_date, requested_time: a.requested_time, confirmed_date: a.confirmed_date, confirmed_start_time: a.confirmed_start_time, confirmed_end_time: a.confirmed_end_time, appointment_status: a.appointment_status, machine_slot_id: a.machine_slot_id };
          const releasedCapacity = Boolean(a.machine_slot_id);
          if (a.machine_slot_id) {
            const machineSlot = db.machine_slots.find((ms) => ms.machine_slot_id === a.machine_slot_id);
            if (machineSlot && machineSlot.appointment_id === a.appointment_id) {
              machineSlot.appointment_id = null;
              if (['Booked', 'Reserved'].includes(machineSlot.slot_status)) machineSlot.slot_status = 'Available';
            }
            a.machine_slot_id = null;
          }
          if (!a.original_details || !Object.keys(a.original_details).length) a.original_details = original;
          a.is_cancelled = true;
          a.cancelled_at = nowISO();
          a.cancellation_reason = reason;
          a.cancelled_by_role = 'patient';
          a.attendance_flag = 'Cancelled';
          a.reschedule_requested = false;
          a.cancellation_request = { status: 'Approved', reason, requested_at: nowISO(), processed_at: nowISO(), requested_by: actor.user.id, original_status: a.appointment_status, original_snapshot: original, automatic: true };
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: 'Cancelled by Patient', timestamp: nowISO(), remarks: reason || 'Patient cancelled the appointment.' }];
          a.updated_at = nowISO();
          addNotification(db, actor.user.id, { title: 'Appointment Cancelled', message: 'Your appointment was cancelled.', notification_type: 'Appointment', related_appointment_id: a.appointment_id, destination: { panel: 'patient', section: 'book-appointment', appointment_id: a.appointment_id }, action_label: 'Open appointment' });
          addAudit(db, actor, { activity: 'Appointment Cancelled by Patient', module: 'Appointments', recordId: a.appointment_id, details: { reason, released_capacity: releasedCapacity } });
          saveDb(db);
          return ok({ success: true, status: 'Cancelled', is_cancelled: true });
        }

        case 'assign_machine_and_confirm_appointment': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized: staff access required.');
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          const m = db.dialysis_machines.find((x) => x.machine_id === args.p_machine_id);
          if (!a || !m) return err('Appointment or machine not found.');
          if (actor.role !== 'super_admin' && !actor.staff?.permissions?.manage_appointments) return err('Unauthorized: appointment-management permission required.');
          if (a.is_cancelled || !['Pending', 'Under Review'].includes(a.appointment_status) || a.machine_slot_id) return err('Only an unconfirmed request can be confirmed.');
          if (!m.is_active || !['Available', 'Occupied'].includes(m.machine_status)) return err('The selected machine is unavailable.');
          const missing = (db.config.required_document_types || []).filter((type) => !db.patient_documents.some((d) => d.patient_id === a.patient_id && d.document_type === type && d.is_current !== false && !d.is_outdated && !d.correction_requested && ['Pending', 'Verified'].includes(d.verification_status)));
          if (missing.length) return err(`Current required documents must be submitted before confirmation. Missing: ${missing.join(', ')}.`);
          const configuredSlot = (db.config.time_slots || []).find((s) => s.id === args.p_slot_id);
          const date = args.p_confirmed_date;
          const diff = parseISODate(date) && Math.round((parseISODate(date) - parseISODate(today)) / 86400000);
          if (!configuredSlot || !Number.isFinite(diff) || diff < (db.config.allow_same_day ? 0 : (db.config.min_lead_days ?? 1)) || diff > (db.config.max_advance_days ?? 90) || !(db.config.operating_days || []).includes(isoWeekday(date))) return err('Select an available date and time.');
          ensureSlotsInDb(db, date, date);
          const slot = db.machine_slots.find((ms) => ms.machine_id === m.machine_id && ms.schedule_date === date && ms.slot_key === args.p_slot_id && ms.slot_status === 'Available' && !ms.appointment_id);
          if (!slot) return err('The selected machine is not available for this date and time.');
          const free = db.machine_slots.filter((ms) => ms.schedule_date === date && ms.slot_key === configuredSlot.id && ms.slot_status === 'Available' && db.dialysis_machines.some((machine) => machine.machine_id === ms.machine_id && machine.is_active && ['Available', 'Occupied'].includes(machine.machine_status))).length;
          const pending = db.appointments.filter((item) => item.requested_date === date && item.requested_time === configuredSlot.id && !item.machine_slot_id && !item.is_cancelled && ['Pending', 'Under Review', 'Confirmed'].includes(item.appointment_status)).length;
          const ownReservation = a.requested_date === date && a.requested_time === configuredSlot.id ? 1 : 0;
          if (free - pending + ownReservation <= 0) return err('No eligible machine capacity remains for this date and time.');
          slot.slot_status = 'Booked';
          slot.appointment_id = a.appointment_id;
          a.machine_slot_id = slot.machine_slot_id;
          a.confirmed_date = args.p_confirmed_date;
          a.confirmed_start_time = configuredSlot.start_time;
          a.confirmed_end_time = configuredSlot.end_time;
          a.appointment_status = 'Confirmed';
          a.processed_by = actor.staff?.staff_id || null;
          a.staff_remarks = args.p_remarks || a.staff_remarks;
          a.machine_snapshot = { machine_id: m.machine_id, machine_code: m.machine_code, machine_name: m.machine_name };
          a.status_history = [...(a.status_history || []), { status: 'Confirmed', event_type: 'Confirmed & Machine Assigned', timestamp: nowISO(), remarks: `Assigned to ${m.machine_code}.` }];
          a.updated_at = nowISO();
          const patient = db.patients.find((p) => p.patient_id === a.patient_id);
          addNotification(db, patient?.user_id, { title: 'Appointment Confirmed', message: `Your appointment is confirmed for ${a.confirmed_date}, ${configuredSlot.display || configuredSlot.id}.`, notification_type: 'Appointment', related_appointment_id: a.appointment_id, destination: { panel: 'patient', section: 'book-appointment', appointment_id: a.appointment_id }, action_label: 'Open appointment' });
          addAudit(db, actor, { activity: 'Confirmed Appointment & Assigned Machine', module: 'Appointments', recordId: a.appointment_id, details: { machine_code: m.machine_code }, severity: 'Info' });
          saveDb(db);
          return ok(a);
        }

        case 'set_appointment_status': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized: staff access required.');
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          if (actor.role !== 'super_admin' && !actor.staff?.permissions?.manage_appointments) return err('Unauthorized: appointment-management permission required.');
          if (a.is_cancelled || !['Pending', 'Under Review'].includes(a.appointment_status) || a.machine_slot_id) return err('Only unconfirmed requests can change status here.');
          if (!['Pending', 'Under Review', 'Rejected'].includes(args.p_status)) return err('Invalid appointment status.');
          if (args.p_status === 'Rejected' && !String(args.p_remarks || '').trim()) return err('A reason is required when rejecting an appointment.');
          a.appointment_status = args.p_status;
          if (args.p_remarks !== undefined) a.staff_remarks = args.p_remarks;
          a.processed_by = actor.staff?.staff_id || null;
          a.status_history = [...(a.status_history || []), { status: args.p_status, event_type: `Status: ${args.p_status}`, timestamp: nowISO(), remarks: args.p_remarks || null }];
          a.updated_at = nowISO();
          const patient = db.patients.find((p) => p.patient_id === a.patient_id);
          addNotification(db, patient?.user_id, { title: 'Appointment Status Updated', message: `Your appointment status is now ${args.p_status}.${args.p_remarks ? ` Staff remarks: ${args.p_remarks}` : ''}`, notification_type: 'Appointment', related_appointment_id: a.appointment_id, destination: { panel: 'patient', section: 'book-appointment', appointment_id: a.appointment_id }, action_label: 'Open appointment' });
          addAudit(db, actor, { activity: `Appointment ${args.p_status}`, module: 'Appointments', recordId: a.appointment_id, severity: 'Info' });
          saveDb(db);
          return ok(a);
        }

        case 'request_document_correction': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          a.appointment_status = 'Under Review';
          a.correction_request = { document_type: args.p_document_type, notes: args.p_notes, requested_at: nowISO() };
          const doc = db.patient_documents.find((d) => d.patient_id === a.patient_id && d.document_type === args.p_document_type && d.is_current !== false);
          if (doc) {
            doc.correction_requested = true;
            doc.correction_notes = args.p_notes;
            doc.verification_status = 'Needs Correction';
          }
          a.status_history = [...(a.status_history || []), { status: 'Under Review', event_type: 'Document Correction Requested', timestamp: nowISO(), remarks: args.p_notes }];
          saveDb(db);
          return ok(a);
        }

        case 'process_reschedule_request': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          const req = a.reschedule_request || {};
          a.reschedule_requested = false;
          if (args.p_action === 'approve' && req.new_date) {
            const slot = (db.config.time_slots || []).find((s) => s.id === req.new_time);
            a.requested_date = req.new_date;
            a.requested_time = req.new_time;
            if (a.appointment_status === 'Confirmed') {
              a.confirmed_date = req.new_date;
              if (slot) { a.confirmed_start_time = slot.start_time; a.confirmed_end_time = slot.end_time; }
            }
            a.reschedule_request = { ...req, status: 'Approved', processed_at: nowISO() };
          } else {
            a.reschedule_request = { ...req, status: 'Denied', processed_at: nowISO() };
          }
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: `Reschedule ${args.p_action === 'approve' ? 'Approved' : 'Denied'}`, timestamp: nowISO(), remarks: args.p_remarks || null }];
          saveDb(db);
          return ok(a);
        }

        case 'process_cancellation_request': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          if (args.p_action === 'approve') {
            a.is_cancelled = true;
            a.cancelled_at = nowISO();
            a.attendance_flag = 'Cancelled';
            a.cancellation_request = { ...(a.cancellation_request || {}), status: 'Approved', processed_at: nowISO() };
            if (a.machine_slot_id) {
              const ms = db.machine_slots.find((s) => s.machine_slot_id === a.machine_slot_id);
              if (ms) { ms.slot_status = 'Available'; ms.appointment_id = null; }
            }
          } else {
            a.cancellation_request = { ...(a.cancellation_request || {}), status: 'Denied', processed_at: nowISO() };
          }
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: `Cancellation ${args.p_action === 'approve' ? 'Approved' : 'Denied'}`, timestamp: nowISO(), remarks: args.p_remarks || null }];
          saveDb(db);
          return ok(a);
        }

        case 'record_appointment_attendance': {
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          a.attendance_flag = args.p_attendance_flag;
          a.attendance_recorded_by = actor.staff?.staff_id || null;
          a.attendance_recorded_at = nowISO();
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: `Attendance: ${args.p_attendance_flag}`, timestamp: nowISO(), remarks: args.p_remarks || null }];
          saveDb(db);
          return ok(a);
        }

        case 'generate_recurring_appointments': {
          const pId = args.p_patient_id;
          const mProfile = db.patient_medical_profiles.find((m) => m.patient_id === pId);
          if (mProfile) {
            mProfile.recurring_days = args.p_recurring_days || [];
            mProfile.preferred_time = args.p_preferred_time;
            mProfile.schedule_verified_by = actor.staff?.staff_id || null;
            mProfile.schedule_verified_at = nowISO();
          }
          const slot = (db.config.time_slots || []).find((s) => s.id === args.p_preferred_time);
          const generated = [];
          const skipped = [];
          for (const d of isodateRange(args.p_start_date, args.p_end_date)) {
            if (!(args.p_recurring_days || []).includes(weekdayName(d))) continue;
            const dup = db.appointments.some((a) => a.patient_id === pId && a.requested_date === d && !a.is_cancelled);
            if (dup) { skipped.push(d); continue; }
            const appt = {
              appointment_id: uuid(), patient_id: pId, machine_slot_id: null, processed_by: actor.staff?.staff_id || null,
              requested_date: d, requested_time: args.p_preferred_time,
              requested_start_time: slot?.start_time || null, requested_end_time: slot?.end_time || null,
              confirmed_date: null, confirmed_start_time: null, confirmed_end_time: null,
              appointment_status: 'Pending', staff_remarks: 'Generated from verified recurring schedule.',
              recurrence_group_id: uuid(), is_recurring: true, is_cancelled: false,
              attendance_flag: 'Scheduled',
              status_history: [{ status: 'Pending', event_type: 'Recurring Request Generated', timestamp: nowISO(), remarks: null }],
              request_type: 'Recurring', original_details: {}, reschedule_request: {}, cancellation_request: {}, correction_request: {},
              machine_snapshot: {}, submitted_by: actor.user?.id || null, created_at: nowISO(), updated_at: nowISO()
            };
            db.appointments.unshift(appt);
            generated.push(appt);
          }
          saveDb(db);
          return ok({ generated, skipped, schedule_changed: false, superseded: 0 });
        }

        case 'register_patient_document': {
          if (!actor.patient) return err('Active patient record required.');
          let version = 1;
          if (args.p_replaces_document_id) {
            const old = db.patient_documents.find((d) => d.document_id === args.p_replaces_document_id);
            if (old) { old.is_current = false; version = (old.version || 1) + 1; }
          }
          for (const d of db.patient_documents) {
            if (d.patient_id === actor.patient.patient_id && d.document_type === args.p_document_type && d.is_current !== false) {
              d.is_current = false;
              version = Math.max(version, (d.version || 1) + 1);
            }
          }
          const doc = {
            document_id: uuid(),
            patient_id: actor.patient.patient_id,
            document_type: args.p_document_type,
            file_path: args.p_file_path,
            file_name: args.p_file_name,
            file_size: args.p_file_size,
            mime_type: args.p_mime_type,
            storage_bucket: 'patient-documents',
            uploaded_at: nowISO(),
            uploaded_by: actor.user.id,
            verification_status: 'Pending',
            reviewed_by: null, reviewed_at: null, remarks: null,
            is_released_to_patient: true, is_current: true, version,
            replaces_document_id: args.p_replaces_document_id || null,
            correction_requested: false, correction_notes: null, is_outdated: false
          };
          db.patient_documents.unshift(doc);
          saveDb(db);
          return ok(doc);
        }

        case 'verify_document': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized: staff access required.');
          const doc = db.patient_documents.find((d) => d.document_id === args.p_document_id);
          if (!doc) return err('Document not found.');
          doc.verification_status = args.p_status;
          doc.remarks = args.p_remarks || null;
          doc.reviewed_by = actor.staff?.staff_id || null;
          doc.reviewed_at = nowISO();
          doc.correction_requested = args.p_status === 'Needs Correction';
          if (args.p_status === 'Needs Correction') doc.correction_notes = args.p_remarks;
          addAudit(db, actor, { activity: `Document ${args.p_status}`, module: 'Documents', recordId: doc.document_id, severity: 'Info' });
          saveDb(db);
          return ok(doc);
        }

        case 'register_authorized_medical_file': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized: staff access required.');
          const doc = {
            document_id: uuid(),
            patient_id: args.p_patient_id,
            document_type: 'Authorized Medical File',
            file_path: args.p_file_path,
            file_name: args.p_file_name,
            file_size: args.p_file_size,
            mime_type: args.p_mime_type,
            storage_bucket: 'authorized-medical-files',
            uploaded_at: nowISO(),
            uploaded_by: actor.user?.id || null,
            verification_status: 'Verified',
            reviewed_by: actor.staff?.staff_id || null,
            reviewed_at: nowISO(),
            remarks: args.p_remarks || null,
            is_released_to_patient: Boolean(args.p_is_released),
            is_current: true, version: 1,
            correction_requested: false, is_outdated: false
          };
          db.patient_documents.unshift(doc);
          saveDb(db);
          return ok(doc);
        }

        case 'set_document_release': {
          const doc = db.patient_documents.find((d) => d.document_id === args.p_document_id);
          if (!doc) return err('Document not found.');
          doc.is_released_to_patient = Boolean(args.p_release);
          saveDb(db);
          return ok(doc);
        }

        case 'record_dialysis_session': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized: staff access required.');
          const a = db.appointments.find((x) => x.appointment_id === args.p_appointment_id);
          if (!a) return err('Appointment not found.');
          const ms = a.machine_slot_id ? db.machine_slots.find((s) => s.machine_slot_id === a.machine_slot_id) : null;
          const machineId = ms?.machine_id || db.dialysis_machines[0]?.machine_id;
          if (ms && args.p_session_status === 'Completed') ms.slot_status = 'Completed';
          a.attendance_flag = args.p_attendance_flag || 'Attended';
          a.status_history = [...(a.status_history || []), { status: a.appointment_status, event_type: 'Session Recorded', timestamp: nowISO(), remarks: `Session: ${args.p_session_status}` }];
          const sess = {
            session_id: uuid(),
            appointment_id: a.appointment_id,
            patient_id: a.patient_id,
            machine_id: machineId,
            recorded_by: actor.staff?.staff_id || null,
            treatment_date: args.p_treatment_date,
            actual_start_time: args.p_start_time,
            actual_end_time: args.p_end_time,
            pre_dialysis_weight: args.p_pre_weight,
            post_dialysis_weight: args.p_post_weight,
            blood_pressure_pre: args.p_bp_pre,
            blood_pressure_post: args.p_bp_post,
            ultrafiltration_volume: args.p_ultrafiltration,
            session_status: args.p_session_status,
            is_released_to_patient: Boolean(args.p_is_released),
            released_at: args.p_is_released ? nowISO() : null,
            released_by: args.p_is_released ? actor.staff?.staff_id : null,
            released_remarks: args.p_released_remarks || null,
            patient_visible_notes: args.p_patient_visible_notes || null,
            treatment_notes: args.p_treatment_notes || null,
            created_at: nowISO(), updated_at: nowISO()
          };
          db.dialysis_sessions.unshift(sess);
          addAudit(db, actor, { activity: 'Recorded Dialysis Session', module: 'Dialysis Sessions', recordId: sess.session_id, severity: 'Info' });
          saveDb(db);
          return ok(sess);
        }

        case 'set_session_release': {
          const s = db.dialysis_sessions.find((x) => x.session_id === args.p_session_id);
          if (!s) return err('Session not found.');
          s.is_released_to_patient = Boolean(args.p_release);
          s.released_at = args.p_release ? nowISO() : null;
          saveDb(db);
          return ok(s);
        }

        case 'get_patient_record': {
          const p = db.patients.find((x) => x.patient_id === args.p_patient_id);
          if (!p) return err('Patient not found.');
          const m = db.patient_medical_profiles.find((x) => x.patient_id === p.patient_id) || {};
          const docs = db.patient_documents.filter((d) => d.patient_id === p.patient_id).map((d) => ({
            ...d, reviewer_name: db.staff.find((s) => s.staff_id === d.reviewed_by)?.full_name || '—'
          }));
          const appts = db.appointments.filter((a) => a.patient_id === p.patient_id).map((a) => ({
            ...a, machine_code: a.machine_snapshot?.machine_code || '—'
          }));
          const sessions = db.dialysis_sessions.filter((s) => s.patient_id === p.patient_id).map((s) => ({
            ...s,
            machine_code: db.dialysis_machines.find((mm) => mm.machine_id === s.machine_id)?.machine_code || '—',
            recorded_by_name: db.staff.find((st) => st.staff_id === s.recorded_by)?.full_name || '—'
          }));
          return ok({ patient: p, medical_profile: m, documents: docs, appointments: appts, sessions });
        }

        case 'confirm_patient_municipality': {
          const p = db.patients.find((x) => x.patient_id === args.p_patient_id);
          if (!p) return err('Patient not found.');
          p.municipality = args.p_municipality;
          p.municipality_source = 'Staff confirmed';
          saveDb(db);
          return ok(p);
        }

        case 'upsert_machine': {
          if (!['staff', 'super_admin'].includes(actor.role)) return err('Unauthorized.');
          if (args.p_machine_id) {
            const m = db.dialysis_machines.find((x) => x.machine_id === args.p_machine_id);
            if (!m) return err('Machine not found.');
            Object.assign(m, {
              machine_code: args.p_machine_code, machine_name: args.p_machine_name,
              machine_status: args.p_machine_status, description: args.p_description,
              maintenance_remarks: args.p_maintenance_remarks, daily_capacity: args.p_daily_capacity ?? m.daily_capacity,
              is_active: args.p_is_active ?? m.is_active, updated_at: nowISO()
            });
            saveDb(db);
            return ok(m);
          }
          const created = {
            machine_id: uuid(), machine_code: args.p_machine_code, machine_name: args.p_machine_name,
            machine_status: args.p_machine_status || 'Available', description: args.p_description || null,
            maintenance_remarks: args.p_maintenance_remarks || null, daily_capacity: args.p_daily_capacity || 3,
            is_active: args.p_is_active ?? true, created_at: nowISO(), updated_at: nowISO()
          };
          db.dialysis_machines.push(created);
          saveDb(db);
          return ok(created);
        }

        case 'set_machine_slot_status': {
          const ms = db.machine_slots.find((s) => s.machine_slot_id === args.p_machine_slot_id);
          if (!ms) return err('Slot not found.');
          ms.slot_status = args.p_status;
          saveDb(db);
          return ok(ms);
        }

        case 'get_staff_dashboard_stats': {
          const appts = db.appointments;
          return ok({
            today,
            todays_appointments: appts.filter((a) => (a.confirmed_date || a.requested_date) === today && !a.is_cancelled).length,
            new_requests: appts.filter((a) => a.appointment_status === 'Pending' && !a.is_cancelled).length,
            under_review: appts.filter((a) => a.appointment_status === 'Under Review' && !a.is_cancelled).length,
            confirmed: appts.filter((a) => a.appointment_status === 'Confirmed' && !a.is_cancelled).length,
            available_machines: db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status)).length,
            occupied_machines: db.dialysis_machines.filter((m) => m.machine_status === 'Occupied').length,
            documents_awaiting_verification: db.patient_documents.filter((d) => d.is_current !== false && ['Pending', 'Needs Correction'].includes(d.verification_status)).length,
            completed_sessions_today: db.dialysis_sessions.filter((s) => s.treatment_date === today && s.session_status === 'Completed').length,
            recent_activities: db.audit_logs.slice(0, 8).map((l) => ({
              audit_id: l.audit_id, activity: l.activity, module: l.affected_module,
              record_id: l.affected_record_id, actor: l.actor_name || l.actor_email || 'System', created_at: l.created_at
            }))
          });
        }

        case 'get_admin_dashboard_stats': {
          return ok({
            total_patients: db.patients.length,
            active_staff: db.staff.filter((s) => s.account_status === 'Active').length,
            total_appointments: db.appointments.length,
            pending: db.appointments.filter((a) => a.appointment_status === 'Pending').length,
            under_review: db.appointments.filter((a) => a.appointment_status === 'Under Review').length,
            confirmed: db.appointments.filter((a) => a.appointment_status === 'Confirmed').length,
            rejected: db.appointments.filter((a) => a.appointment_status === 'Rejected').length,
            completed_sessions: db.dialysis_sessions.filter((s) => s.session_status === 'Completed').length,
            available_machines: db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status)).length,
            total_machines: db.dialysis_machines.filter((m) => m.is_active).length,
            registered_accounts: db.patients.length + db.staff.length,
            completed_appointments: new Set(db.dialysis_sessions.filter((s) => s.session_status === 'Completed' && s.appointment_id).map((s) => s.appointment_id)).size,
            missed_appointments: db.appointments.filter((a) => a.attendance_flag === 'No-Show').length,
            recent_activities: db.audit_logs.slice(0, 10).map((l) => ({
              audit_id: l.audit_id, activity: l.activity, module: l.affected_module,
              record_id: l.affected_record_id, actor: l.actor_name || l.actor_email || 'System', created_at: l.created_at, severity: l.severity
            }))
          });
        }

        case 'get_analytics_bundle': {
          const start = args.p_start_date;
          const end = args.p_end_date;
          const gran = args.p_granularity || 'daily';
          const appts = db.appointments.filter((a) => {
            const d = a.confirmed_date || a.requested_date;
            return d >= start && d <= end;
          });
          const statusCounts = {};
          for (const a of appts) statusCounts[a.appointment_status] = (statusCounts[a.appointment_status] || 0) + 1;
          const activeMachs = db.dialysis_machines.filter((m) => m.is_active && ['Available', 'Occupied'].includes(m.machine_status));
          const slotsInRange = db.machine_slots.filter((ms) => ms.schedule_date >= start && ms.schedule_date <= end && ms.slot_status !== 'Cancelled' && ms.slot_status !== 'Maintenance');
          const occSlots = slotsInRange.filter((ms) => ['Reserved', 'Booked', 'Completed'].includes(ms.slot_status));
          const attended = appts.filter((a) => a.attendance_flag === 'Attended').length;
          const noShow = appts.filter((a) => a.attendance_flag === 'No-Show').length;
          return ok({
            period: { start, end, granularity: gran, timezone: 'Asia/Manila' },
            definition: {
              available_slot: 'One generated MACHINE_SLOTS row for an active machine not marked Maintenance/Offline/Unavailable.',
              occupied_slot: 'A reserved, booked, or completed machine slot in the same range.',
              utilization_formula: '(occupied machine slots / total available machine slots) × 100',
              no_show_formula: '(explicit No-Show / (Attended + No-Show)) × 100'
            },
            patients: { total_registered: db.patients.length, new_in_range: db.patients.length, trend: [] },
            appointments: {
              total_in_range: appts.length,
              pending: appts.filter((a) => a.appointment_status === 'Pending').length,
              under_review: appts.filter((a) => a.appointment_status === 'Under Review').length,
              confirmed: appts.filter((a) => a.appointment_status === 'Confirmed').length,
              rejected: appts.filter((a) => a.appointment_status === 'Rejected').length,
              trend: []
            },
            sessions: {
              completed_in_range: db.dialysis_sessions.filter((s) => s.treatment_date >= start && s.treatment_date <= end && s.session_status === 'Completed').length
            },
            machine_utilization: {
              total_available_slots: slotsInRange.length,
              occupied_slots: occSlots.length,
              rate: slotsInRange.length ? Number(((occSlots.length / slotsInRange.length) * 100).toFixed(2)) : 0,
              by_machine: activeMachs.map((m) => ({
                machine_code: m.machine_code,
                machine_name: m.machine_name,
                available_slots: slotsInRange.filter((s) => s.machine_id === m.machine_id).length,
                occupied_slots: occSlots.filter((s) => s.machine_id === m.machine_id).length
              }))
            },
            no_show: {
              attended_recorded: attended, no_show_recorded: noShow,
              rate: (attended + noShow) > 0 ? Number(((noShow / (attended + noShow)) * 100).toFixed(2)) : 0,
              note: 'Only explicit staff-recorded Attended and No-Show outcomes are included.'
            },
            appointment_status_counts: statusCounts
          });
        }

        case 'get_analytics_trends': {
          const f = args.p_filters || {};
          const from = f.date_from || args.p_start_date;
          const to = f.date_to || args.p_end_date;
          const gran = args.p_granularity || 'daily';
          const appts = db.appointments.filter((a) => dateMatch(a.confirmed_date || a.requested_date, from, to, f.month, f.year));
          const sessions = db.dialysis_sessions.filter((s) => s.session_status === 'Completed' && dateMatch(s.treatment_date, from, to, f.month, f.year));
          const map = new Map();
          for (const a of appts) {
            const k = periodKey(a.confirmed_date || a.requested_date, gran);
            if (!map.has(k)) map.set(k, { period: k, total: 0, confirmed: 0, pending: 0 });
            const row = map.get(k);
            row.total += 1;
            if (a.appointment_status === 'Confirmed') row.confirmed += 1;
            if (a.appointment_status === 'Pending') row.pending += 1;
          }
          const trend = [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
          return ok({
            applied: { from, to, month: f.month || null, year: f.year || null },
            kpis: {
              appointments_total: appts.length,
              confirmed: appts.filter((a) => a.appointment_status === 'Confirmed').length,
              pending: appts.filter((a) => a.appointment_status === 'Pending').length,
              completed_sessions: sessions.length
            },
            trend,
            recommendations: appts.length ? [] : [{ severity: 'info', area: 'Appointments', message: 'No appointment requests match these filters.' }]
          });
        }

        case 'get_analytics_demographics': {
          const f = args.p_filters || {};
          const filtered = db.patients.filter((p) => !p.created_at || String(p.created_at).slice(0, 10) <= args.p_end_date).map((p) => ({
            ...p,
            age_group: ageGroup(p.date_of_birth, today),
            sex_label: p.sex || 'Not recorded',
            muni_label: p.municipality || 'Not recorded'
          })).filter((p) => (!f.age_group || p.age_group === f.age_group) && (!f.sex || p.sex_label === f.sex) && (!f.municipality || p.muni_label === f.municipality));
          const ageSexMap = new Map();
          const muniMap = new Map();
          for (const p of filtered) {
            const ask = `${p.age_group}|${p.sex_label}`;
            if (!ageSexMap.has(ask)) ageSexMap.set(ask, { age_group: p.age_group, sex: p.sex_label, patients: 0 });
            ageSexMap.get(ask).patients += 1;
            if (!muniMap.has(p.muni_label)) muniMap.set(p.muni_label, { municipality: p.muni_label, patients: 0, to_confirm: 0 });
            const mr = muniMap.get(p.muni_label);
            mr.patients += 1;
            if (p.municipality_source === 'Matched from address - staff to confirm') mr.to_confirm += 1;
          }
          return ok({
            total: filtered.length,
            to_confirm: filtered.filter((p) => p.municipality_source === 'Matched from address - staff to confirm').length,
            not_recorded: filtered.filter((p) => !p.municipality).length,
            age_sex: [...ageSexMap.values()],
            municipality: [...muniMap.values()],
            recommendations: []
          });
        }

        case 'get_analytics_attendance': {
          const f = args.p_filters || {};
          const from = f.date_from || args.p_start_date;
          const to = f.date_to || args.p_end_date;
          const appts = db.appointments.filter((a) => dateMatch(a.confirmed_date || a.requested_date, from, to, f.month, f.year));
          const completedIds = new Set(db.dialysis_sessions.filter((s) => s.session_status === 'Completed' && s.appointment_id).map((s) => s.appointment_id));
          let att = 0, miss = 0, canc = 0, sched = 0;
          const statusCounts = {};
          for (const a of appts) {
            const done = completedIds.has(a.appointment_id);
            if (done) att += 1;
            else if (a.is_cancelled || a.attendance_flag === 'Cancelled') canc += 1;
            else if (a.attendance_flag === 'No-Show') miss += 1;
            else sched += 1;
            const status = a.is_cancelled ? 'Cancelled' : a.appointment_status;
            statusCounts[status] = (statusCounts[status] || 0) + 1;
          }
          const explicit = att + miss + canc;
          const recommendations = [];
          if (explicit < 10) recommendations.push({ severity: 'info', area: 'Attendance', message: `Only ${explicit} recorded outcomes in this selection; recommendations start at 10.` });
          else {
            if (att + miss && miss / (att + miss) >= 0.15) recommendations.push({ severity: 'warning', area: 'Attendance', message: 'Missed appointments are elevated. Review reminders and follow-up procedures.' });
            if (canc / explicit >= 0.2) recommendations.push({ severity: 'warning', area: 'Cancellations', message: 'Cancellations are elevated. Review cancellation reasons and available capacity.' });
          }
          return ok({
            counts: { attended: att, missed: miss, cancelled: canc, scheduled_not_recorded: sched },
            rates: {
              attendance_rate: (att + miss) > 0 ? Number(((att / (att + miss)) * 100).toFixed(2)) : null,
              missed_rate: (att + miss) > 0 ? Number(((miss / (att + miss)) * 100).toFixed(2)) : null,
              cancellation_rate: explicit > 0 ? Number(((canc / explicit) * 100).toFixed(2)) : null
            },
            status_counts: statusCounts,
            thresholds: { min_recorded_outcomes: 10, missed_rate_pct: 15, cancel_rate_pct: 20 },
            recommendations
          });
        }

        case 'get_analytics_machines': {
          const f = args.p_filters || {};
          const from = f.date_from || args.p_start_date;
          const to = f.date_to || args.p_end_date;
          const machs = db.dialysis_machines.filter((m) => m.is_active && (!f.machine_id || m.machine_id === f.machine_id));
          const slots = db.machine_slots.filter((ms) => dateMatch(ms.schedule_date, from, to, f.month, f.year) && machs.some((m) => m.machine_id === ms.machine_id));
          const avail = slots.filter((s) => s.slot_status !== 'Cancelled' && s.slot_status !== 'Maintenance').length;
          const occ = slots.filter((s) => ['Reserved', 'Booked', 'Completed'].includes(s.slot_status)).length;
          const windows = (db.config.time_slots || []).map((t) => {
            const ws = slots.filter((s) => s.slot_key === t.id);
            const available = ws.filter((s) => !['Cancelled', 'Maintenance'].includes(s.slot_status)).length;
            const occupied = ws.filter((s) => ['Reserved', 'Booked', 'Completed'].includes(s.slot_status)).length;
            return { window_start: t.start_time, available_slots: available, occupied_slots: occupied, rate: available ? Number(((occupied / available) * 100).toFixed(2)) : 0 };
          });
          const recommendations = windows.filter((w) => w.available_slots >= 10 && (w.rate >= 85 || w.rate < 30)).map((w) => ({
            severity: w.rate >= 85 ? 'warning' : 'info', area: 'Machine capacity',
            message: `The ${w.window_start} window is ${w.rate}% utilized across ${w.available_slots} generated usable slots. Review capacity and flexible scheduling for this window.`
          }));
          return ok({
            kpis: {
              total_available_slots: avail,
              occupied_slots: occ,
              rate: avail ? Number(((occ / avail) * 100).toFixed(2)) : 0,
              machines_in_scope: machs.length
            },
            by_machine: machs.map((m) => ({
              machine_id: m.machine_id, machine_code: m.machine_code, machine_name: m.machine_name, machine_status: m.machine_status,
              available_slots: slots.filter((s) => s.machine_id === m.machine_id && s.slot_status !== 'Cancelled' && s.slot_status !== 'Maintenance').length,
              occupied_slots: slots.filter((s) => s.machine_id === m.machine_id && ['Reserved', 'Booked', 'Completed'].includes(s.slot_status)).length
            })),
            windows,
            machines: db.dialysis_machines.filter((m) => m.is_active),
            recommendations
          });
        }

        case 'get_analytics_demand': {
          const f = args.p_filters || {};
          const from = f.date_from || args.p_start_date;
          const to = f.date_to || args.p_end_date;
          const appts = db.appointments.filter((a) => dateMatch(a.requested_date, from, to, f.month, f.year)
            && (!f.weekday || weekdayName(a.requested_date) === f.weekday)
            && (!f.time_slot || a.requested_time === f.time_slot));
          const slotMap = new Map();
          const dayMap = new Map();
          const wdMap = new Map();
          for (const a of appts) {
            slotMap.set(a.requested_time, (slotMap.get(a.requested_time) || 0) + 1);
            const wd = weekdayName(a.requested_date);
            dayMap.set(wd, (dayMap.get(wd) || 0) + 1);
            if (!a.is_cancelled) {
              if (!wdMap.has(wd)) wdMap.set(wd, { weekday: wd, recurring: 0, one_off: 0 });
              const r = wdMap.get(wd);
              if (a.is_recurring) r.recurring += 1; else r.one_off += 1;
            }
          }
          const topSlot = [...slotMap.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0];
          const recommendations = [];
          if (!appts.length) recommendations.push({ severity: 'info', area: 'Demand', message: 'No requests match this period.' });
          else if (appts.length >= 10 && topSlot && Math.round(topSlot[1] / appts.length * 100) >= 60) recommendations.push({
            severity: 'warning', area: 'Demand', message: `${Math.round(topSlot[1] / appts.length * 100)}% of requests are for the ${topSlot[0]} shift. Review schedule distribution and capacity for that shift.`
          });
          const unverified = db.patient_medical_profiles.filter((m) => (m.recurring_days || []).length > 0 && !m.schedule_verified_at).length;
          if (unverified) recommendations.push({ severity: 'warning', area: 'Recurring schedules', message: `${unverified} recurring schedule(s) await staff verification.` });
          return ok({
            total_requests: appts.length,
            by_slot: [...slotMap.entries()].map(([label, requests]) => ({ label, requests })),
            by_day: [...dayMap.entries()].map(([label, requests]) => ({ label, requests })),
            by_weekday: [...wdMap.values()],
            recurring: {
              recurring_requests: appts.filter((a) => a.is_recurring).length,
              verified_schedules: db.patient_medical_profiles.filter((m) => m.schedule_verified_at).length,
              unverified_patient_entries: db.patient_medical_profiles.filter((m) => (m.recurring_days || []).length > 0 && !m.schedule_verified_at).length
            },
            time_slots: (db.config.time_slots || []).map((t) => ({ id: t.id, label: t.label, display: t.display })),
            recommendations
          });
        }

        default:
          return err(`Unsupported RPC: ${name}`);
      }
    }
  };
}
