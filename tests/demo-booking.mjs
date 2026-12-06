// Patient-to-staff booking regression against the browser demo client.
import assert from 'node:assert/strict';
import { createDemoSupabaseClient } from '../js/core/demo-supabase.js';
import { addDays, manilaTodayISO, parseISODate } from '../js/core/dom.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key)
};
const client = createDemoSupabaseClient();
const login = async (email) => {
  const result = await client.auth.signInWithPassword({ email, password: 'Password123!' });
  assert.equal(result.error, null, result.error?.message);
};
let date = addDays(manilaTodayISO(), 7);
while (parseISODate(date).getUTCDay() === 0) date = addDays(date, 1);
await login('patient@reliance.local');
const request = await client.rpc('create_appointment_request', { p_requested_date: date, p_requested_time: 'Morning' });
assert.equal(request.error, null, request.error?.message);
const id = request.data.appointment_id;
const duplicate = await client.rpc('create_appointment_request', { p_requested_date: date, p_requested_time: 'Morning' });
assert.ok(duplicate.error, 'Duplicate request must be rejected');
await login('staff@reliance.local');
const db = JSON.parse(store.get('reliance-demo-db-v1'));
assert.ok(db.notifications.some((n) => n.related_appointment_id === id && n.recipient_user_id === db.staff[0].user_id));
const machine = db.dialysis_machines.find((m) => m.is_active && m.machine_status === 'Available');
const args = { p_appointment_id: id, p_machine_id: machine.machine_id, p_confirmed_date: date, p_slot_id: 'Morning', p_start_time: '08:00', p_end_time: '11:00' };
const unverifiedDb = JSON.parse(store.get('reliance-demo-db-v1'));
const document = unverifiedDb.patient_documents.find((d) => d.patient_id === request.data.patient_id && d.document_type === 'Valid Identification');
document.verification_status = 'Pending';
store.set('reliance-demo-db-v1', JSON.stringify(unverifiedDb));
const unverified = await client.rpc('assign_machine_and_confirm_appointment', args);
assert.ok(unverified.error, 'Unverified required documents must block confirmation');
document.verification_status = 'Verified';
store.set('reliance-demo-db-v1', JSON.stringify(unverifiedDb));
const confirmed = await client.rpc('assign_machine_and_confirm_appointment', args);
assert.equal(confirmed.error, null, confirmed.error?.message);
const invalidTransition = await client.rpc('set_appointment_status', { p_appointment_id: id, p_status: 'Rejected', p_remarks: 'test' });
assert.ok(invalidTransition.error, 'Confirmed appointments cannot be rejected via status update');
const after = JSON.parse(store.get('reliance-demo-db-v1'));
assert.ok(after.notifications.some((n) => n.related_appointment_id === id && n.title === 'Appointment Confirmed'));
const slot = after.machine_slots.find((s) => s.appointment_id === id);
assert.equal(slot?.slot_status, 'Booked');
// A second pending request cannot take the occupied machine slot.
const secondId = 'test-conflict';
after.appointments.push({ appointment_id: secondId, patient_id: request.data.patient_id, requested_date: date, requested_time: 'Morning', appointment_status: 'Pending', machine_slot_id: null, is_cancelled: false, status_history: [] });
store.set('reliance-demo-db-v1', JSON.stringify(after));
const conflict = await client.rpc('assign_machine_and_confirm_appointment', { ...args, p_appointment_id: secondId });
assert.ok(conflict.error, 'A booked machine must not be reassigned');
await login('patient@reliance.local');
const staffNotificationsBefore = JSON.parse(store.get('reliance-demo-db-v1')).notifications.filter((n) => n.recipient_user_id === db.staff[0].user_id).length;
const cancellation = await client.rpc('request_cancellation', { p_appointment_id: id, p_reason: 'Schedule conflict' });
assert.equal(cancellation.error, null, cancellation.error?.message);
assert.equal(cancellation.data.is_cancelled, true);
const repeatCancellation = await client.rpc('request_cancellation', { p_appointment_id: id });
assert.ok(repeatCancellation.error, 'Duplicate cancellations must be rejected');
const cancelledDb = JSON.parse(store.get('reliance-demo-db-v1'));
const cancelledAppt = cancelledDb.appointments.find((a) => a.appointment_id === id);
assert.equal(cancelledAppt.is_cancelled, true, 'Cancellation must remain in appointment history');
assert.equal(cancelledAppt.attendance_flag, 'Cancelled');
assert.equal(cancelledAppt.machine_slot_id, null);
assert.equal(cancelledDb.machine_slots.find((s) => s.machine_slot_id === slot.machine_slot_id).slot_status, 'Available');
assert.equal(cancelledDb.notifications.filter((n) => n.recipient_user_id === db.staff[0].user_id).length, staffNotificationsBefore, 'Cancellation must not notify staff');
const pendingCancellation = await client.rpc('request_cancellation', { p_appointment_id: secondId });
assert.equal(pendingCancellation.error, null, pendingCancellation.error?.message);
const pendingDb = JSON.parse(store.get('reliance-demo-db-v1'));
assert.equal(pendingDb.appointments.find((a) => a.appointment_id === secondId).is_cancelled, true, 'Unconfirmed requests cancel immediately too');
await login('admin@reliance.local');
const analytics = await client.rpc('get_analytics_attendance', { p_start_date: date, p_end_date: date });
assert.equal(analytics.error, null);
assert.ok(analytics.data.counts.cancelled >= 1, 'Cancellation must appear in analytics');
assert.ok(analytics.data.status_counts.Cancelled >= 1, 'Cancelled status must appear in analytics');
console.log('Demo booking checks passed.');
