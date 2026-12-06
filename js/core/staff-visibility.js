// Cancelled appointments remain in the database and administrator analytics, but
// are not part of the staff's operational appointment views.
export const isStaffVisibleAppointment = (appointment) => !appointment?.is_cancelled && appointment?.appointment_status !== 'Cancelled';

export function visibleStaffNotifications(notifications, appointments) {
  const visible = new Set(appointments.filter(isStaffVisibleAppointment).map((a) => a.appointment_id));
  return notifications.filter((n) => !n.related_appointment_id || visible.has(n.related_appointment_id));
}
