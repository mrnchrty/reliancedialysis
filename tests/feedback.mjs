// Exercise notification routing with a lightweight DOM and dialog stand-in.
import assert from 'node:assert/strict';
class FakeNode {
  constructor(tag = '') { this.tag = tag; this.children = []; this.parent = null; this.attrs = {}; this.listeners = {}; this.className = ''; this.open = false; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  get isConnected() { let node = this; while (node.parent) node = node.parent; return node === globalThis.document?.body; }
  contains(target) { return this === target || this.children.some((c) => c.contains(target)); }
  closest(selector) {
    let node = this;
    const parts = selector.split(',').map((x) => x.trim());
    while (node) {
      if (parts.some((part) => part === 'dialog.modal' ? node.tag === 'dialog' && node.className.split(' ').includes('modal') : part.startsWith('.') ? node.className.split(' ').includes(part.slice(1)) : part === node.tag)) return node;
      node = node.parent;
    }
    return null;
  }
  insertAdjacentElement(where, node) {
    if (!this.parent) return;
    if (node.parent) node.remove();
    const at = this.parent.children.indexOf(this) + (where === 'afterend' ? 1 : 0);
    this.parent.children.splice(at, 0, node); node.parent = this.parent;
  }
  append(...items) { for (const item of items) { if (item.parent) item.remove(); item.parent = this; this.children.push(item); } }
  replaceChildren(...items) { for (const child of this.children) child.parent = null; this.children = []; this.append(...items); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); this.parent = null; }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  querySelectorAll(selector) {
    const out = [];
    const matches = (n) => selector === 'dialog.modal[open]' ? n.tag === 'dialog' && n.className.split(' ').includes('modal') && n.open : selector.startsWith('.') ? n.className.split(' ').includes(selector.slice(1)) : selector.startsWith('#') ? n.attrs.id === selector.slice(1) : false;
    const walk = (n) => { for (const child of n.children) { if (matches(child)) out.push(child); walk(child); } };
    walk(this); return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  showModal() { this.open = true; }
  close() { this.open = false; for (const fn of this.listeners.close || []) fn(); }
}
globalThis.Node = FakeNode;
globalThis.Element = FakeNode;
const body = new FakeNode('body');
const handlers = {};
globalThis.document = { body, createElement: (tag) => new FakeNode(tag), createTextNode: () => new FakeNode('#text'), querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), addEventListener: (type, fn) => { handlers[type] = fn; } };
const { toast, openModal, printReport } = await import('../js/core/ui.js');
const pageMessage = toast('Saved', 'success', 10);
assert.equal(pageMessage.parent, document.querySelector('#toast-root'));
const section = new FakeNode('section'); body.append(section);
const card = new FakeNode('div'); card.className = 'card'; section.append(card);
const button = new FakeNode('button'); card.append(button);
handlers.click({ target: button });
const nearbyMessage = toast('Saved nearby', 'success', 10);
assert.equal(nearbyMessage.parent, document.querySelector('#toast-root'));
assert.equal(nearbyMessage.parent.parent, section, 'Page feedback is placed near the action card');
const outer = openModal({ title: 'Outer', content: '' });
const inner = openModal({ title: 'Inner', content: '' });
assert.notEqual(outer.dialog.attrs['aria-labelledby'], inner.dialog.attrs['aria-labelledby']);
const message = toast('Try again', 'error', 10);
assert.equal(message.parent, inner.dialog.querySelector('.modal-toast-root'));
inner.close();
assert.equal(message.parent, outer.dialog.querySelector('.modal-toast-root'));
outer.close();
assert.equal(message.parent, document.querySelector('#toast-root'));
const { patientChatAnswer } = await import('../js/core/patient-chat-help.js');
assert.equal(patientChatAnswer('How can I cancel my appointment?').action.section, 'book-appointment');
assert.equal(patientChatAnswer('Where is my document status?').action.section, 'my-records');
assert.match(patientChatAnswer('What is my appointment status?').text, /cannot see/);
assert.match(patientChatAnswer('I have chest pain and want an appointment').text, /emergency services/);
assert.match(patientChatAnswer('paano mag book', 'tl').text, /Book Appointment/);
assert.equal(patientChatAnswer('unrecognized unusual question'), null);
const { patientAppointmentCardHtml, patientRecordReportHtml } = await import('../js/core/reports.js');
const reportCard = patientAppointmentCardHtml({ appointment: { appointment_id: 'cab97b51-0000', appointment_status: 'Confirmed', confirmed_date: '2026-12-18', confirmed_start_time: '11:00:00', confirmed_end_time: '14:00:00', created_at: '2026-12-06T13:28:00Z' }, patient: { full_name: 'Test <Patient>' }, medical_profile: { diagnosis: 'PRIVATE DIAGNOSIS' } });
for (const text of ['#CAB97B51', 'Confirmed', 'Date', 'Shift', 'Patient', 'Location', 'Requested on', 'Test &lt;Patient&gt;']) assert.ok(reportCard.includes(text), text);
assert.ok(!reportCard.includes('PRIVATE DIAGNOSIS'));
assert.ok(patientAppointmentCardHtml({ appointment: { is_cancelled: true, appointment_status: 'Confirmed' } }).includes('Cancelled'));
const medicalReport = patientRecordReportHtml({ patient: { full_name: '<Patient>' }, medical_profile: { diagnosis: 'Kidney condition', weight: 65 }, appointments: [{ appointment_id: 'abc12345-0000', requested_date: '2026-12-10', appointment_status: 'Pending' }] });
for (const text of ['&lt;Patient&gt;', 'Medical profile', '65 kg', 'ABC12345', 'Pending']) assert.ok(medicalReport.includes(text), text);
assert.ok(!medicalReport.includes('[Ref]'));
printReport({ title: 'Example', content: '<p>Report content</p>' });
const reportDialog = document.querySelector('dialog.modal[open]');
const frame = reportDialog.querySelector('.report-preview');
assert.ok(frame.srcdoc.includes('<p>Report content</p>'));
assert.ok(frame.srcdoc.includes('Dialysis Center Inc.'));
assert.ok(frame.srcdoc.includes('Mabini, Batangas'));
assert.ok(frame.srcdoc.includes('/assets/images/reliance-mark.png'));
assert.ok(!frame.srcdoc.includes('<script>'));
let printed = false;
frame.contentDocument = { readyState: 'complete' };
frame.contentWindow = { focus() {}, print() { printed = true; } };
const footer = reportDialog.querySelector('.modal-footer');
await footer.children[1].listeners.click[0]();
assert.equal(printed, true, 'Print dialog is requested by the preview button');
reportDialog.close();
console.log('Feedback routing and print preview checks passed.');
