// Returning patients can reuse current acceptable documents without an upload step.
export function skipBookingDocumentStep(appointments, readiness) {
  return appointments.length > 0 && readiness.every((item) => item.submitted && !item.needsUpload);
}
