import assert from 'node:assert/strict';
import { skipBookingDocumentStep } from '../js/core/booking-steps.js';
const ready = [{ submitted: true, needsUpload: false }, { submitted: true, needsUpload: false }];
assert.equal(skipBookingDocumentStep([{ appointment_id: 'previous' }], ready), true);
assert.equal(skipBookingDocumentStep([], ready), false, 'First bookings retain the document step');
assert.equal(skipBookingDocumentStep([{}], [{ submitted: false, needsUpload: true }]), false);
assert.equal(skipBookingDocumentStep([{}], [{ submitted: true, needsUpload: true }]), false, 'Requested corrections cannot be skipped');
console.log('Booking step checks passed.');
