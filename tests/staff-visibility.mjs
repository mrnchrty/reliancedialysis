import assert from 'node:assert/strict';
import { isStaffVisibleAppointment, visibleStaffNotifications } from '../js/core/staff-visibility.js';
const appointments = [
  { appointment_id: 'active', is_cancelled: false, appointment_status: 'Pending' },
  { appointment_id: 'cancelled', is_cancelled: true, appointment_status: 'Confirmed' },
  { appointment_id: 'legacy', appointment_status: 'Cancelled' }
];
assert.deepEqual(appointments.filter(isStaffVisibleAppointment).map((a) => a.appointment_id), ['active']);
const notifications = [
  { related_appointment_id: 'active' }, { related_appointment_id: 'cancelled' },
  { related_appointment_id: 'legacy' }, { related_appointment_id: null }
];
assert.deepEqual(visibleStaffNotifications(notifications, appointments), [notifications[0], notifications[3]]);
console.log('Staff visibility checks passed.');
