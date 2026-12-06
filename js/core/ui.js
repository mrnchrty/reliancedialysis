// Reusable UI states, dialogs, validation, tables, CSV and print helpers.
import { $, $$, escapeHtml, esc, el, loadingState, errorState, emptyState, csvEscape } from './dom.js';

// Remember the initiating control, not the control that happens to have focus
// after an asynchronous operation finishes. Ignore modal controls: their feedback
// belongs inside the modal until it closes.
let lastPageAction = null;
let pageToastRoot = null;
document.addEventListener?.('click', (event) => {
  const target = event.target instanceof Element ? event.target : event.target?.parentElement;
  const action = target?.closest('button, a, input, select, textarea');
  if (action && !action.closest('dialog.modal')) lastPageAction = action;
}, true);
document.addEventListener?.('submit', (event) => {
  if (event.target instanceof Element && !event.target.closest('dialog.modal')) lastPageAction = event.submitter || event.target;
}, true);

function placePageFeedback(root) {
  // Put feedback alongside the control's action group or card when possible.
  const action = lastPageAction?.isConnected ? lastPageAction : document.activeElement;
  const anchor = action?.closest?.('.form-actions, .toolbar, .card, form, .auth-card, section');
  if (anchor?.isConnected && !anchor.closest('dialog.modal') && !anchor.contains(root)) {
    anchor.insertAdjacentElement('afterend', root);
    return;
  }
  // These anchors survive the panels/auth forms replacing their contents.
  const section = document.querySelector('#section-root, #auth-root');
  if (section?.isConnected) section.insertAdjacentElement('beforebegin', root);
  else if (!root.isConnected) document.body.append(root);
}

function ensureRoots() {
  let toastRoot = pageToastRoot || $('#toast-root');
  if (!toastRoot) {
    toastRoot = el('div', { id: 'toast-root', class: 'toast-root', 'aria-live': 'polite', 'aria-atomic': 'true' });
    pageToastRoot = toastRoot;
    document.body.append(toastRoot);
    // Section re-renders may remove the action's nearby feedback container.
    // Restore still-active messages at the section boundary instead of losing them.
    if (typeof MutationObserver !== 'undefined') {
      const root = toastRoot;
      new MutationObserver(() => {
        if (!root.isConnected && root.children.length) {
          placePageFeedback(root);
          root.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
  }
  let modalRoot = $('#modal-root');
  if (!modalRoot) {
    modalRoot = el('div', { id: 'modal-root' });
    document.body.append(modalRoot);
  }
  return { toastRoot, modalRoot };
}

// Modal dialogs live in the browser's top layer, above ordinary page toasts.
// Keep feedback inside the active dialog; move it to the next visible surface
// if that dialog closes immediately after a successful action.
function activeToastRoot() {
  const { toastRoot, modalRoot } = ensureRoots();
  const dialogs = $$('dialog.modal[open]', modalRoot);
  const modalTarget = dialogs.at(-1)?.querySelector('.modal-toast-root');
  if (modalTarget) return modalTarget;
  placePageFeedback(toastRoot);
  return toastRoot;
}

export function toast(message, type = 'info', timeout = 5200) {
  const toastRoot = activeToastRoot();
  const node = el('div', { class: `toast toast-${type}`, role: type === 'error' ? 'alert' : 'status' },
    el('span', { class: 'toast-icon', 'aria-hidden': 'true', text: type === 'error' ? '!' : type === 'success' ? '✓' : 'i' }),
    el('span', { text: message }),
    el('button', { type: 'button', class: 'icon-btn toast-close', 'aria-label': 'Dismiss message', onClick: () => node.remove(), text: '×' })
  );
  toastRoot.append(node);
  setTimeout(() => node.remove(), timeout);
  return node;
}

export function showLoading(container, label) {
  if (container) container.innerHTML = loadingState(label);
}

export function showError(container, error, onRetry = null) {
  const message = error instanceof Error ? error.message : String(error || 'Unexpected error.');
  if (!container) { toast(message, 'error'); return; }
  container.innerHTML = errorState(message);
  const retry = $('[data-retry]', container);
  if (retry && onRetry) retry.addEventListener('click', onRetry);
  else if (retry) retry.addEventListener('click', () => location.reload());
}

export function showEmpty(container, title, message, actionHtml = '') {
  if (container) container.innerHTML = emptyState(title, message, actionHtml);
}

export function showSuccess(container, title, message, actionHtml = '') {
  if (container) container.innerHTML = `<div class="state-card state-success"><span class="state-icon" aria-hidden="true">✓</span><h3>${esc(title)}</h3><p>${esc(message)}</p>${actionHtml}</div>`;
}

export function validateForm(form, { focus = true } = {}) {
  let valid = true;
  let firstInvalid = null;
  $$('.field-error', form).forEach((node) => { node.textContent = ''; });
  $$('input, select, textarea', form).forEach((field) => {
    field.classList.remove('invalid');
    if (field.disabled || field.type === 'hidden') return;
    let message = '';
    if (field.required && !String(field.value || '').trim()) message = 'This field is required.';
    else if (field.type === 'email' && field.value && !field.checkValidity()) message = 'Enter a valid email address.';
    else if (field.type === 'date' && field.value && !field.checkValidity()) message = 'Enter a valid date.';
    else if (field.minLength > 0 && field.value.length < field.minLength) message = `Use at least ${field.minLength} characters.`;
    else if (!field.checkValidity()) message = field.validationMessage || 'Check this value.';
    if (message) {
      valid = false;
      field.classList.add('invalid');
      const errorNode = field.closest('.form-field')?.querySelector('.field-error')
        || field.closest('.search-select')?.querySelector('.field-error');
      if (errorNode) errorNode.textContent = message;
      if (!firstInvalid) firstInvalid = field;
    }
  });
  if (!valid && focus) firstInvalid?.focus();
  return valid;
}

export function setFormMessage(form, message, type = 'error') {
  let node = $('.form-message', form);
  if (!node) {
    node = el('div', { class: 'form-message', 'aria-live': 'polite' });
    form.prepend(node);
  }
  node.className = `form-message form-message-${type}`;
  node.textContent = message;
}

export async function withButton(button, task, { label = 'Working…', success = null, errorPrefix = '' } = {}) {
  if (!button) return task();
  const original = button.innerHTML;
  button.disabled = true;
  button.innerHTML = `<span class="spinner spinner-small" aria-hidden="true"></span> ${esc(label)}`;
  try {
    const result = await task();
    if (success) toast(success, 'success');
    return result;
  } catch (error) {
    toast(`${errorPrefix}${error instanceof Error ? error.message : String(error)}`, 'error');
    throw error;
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

export function openModal({ title, content, subtitle = '', size = 'medium', actions = [], onClose = null, dismissible = true }) {
  const { modalRoot } = ensureRoots();
  const titleId = `modal-title-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;
  const dialog = el('dialog', { class: `modal modal-${size}`, 'aria-labelledby': titleId });
  const modalToastRoot = el('div', { class: 'modal-toast-root', 'aria-live': 'polite', 'aria-atomic': 'false' });
  const body = el('div', { class: 'modal-body' });
  if (typeof content === 'string') body.innerHTML = content;
  else if (content instanceof Node) body.append(content);
  const footer = el('div', { class: 'modal-footer' });
  const api = {
    dialog, body, footer,
    close() { if (dialog.open) dialog.close(); },
    setContent(next) { if (typeof next === 'string') body.innerHTML = next; else if (next instanceof Node) body.replaceChildren(next); },
    setActions(next) {
      footer.replaceChildren();
      for (const action of next) {
        const btn = el('button', {
          type: 'button', class: `btn ${action.class || 'btn-secondary'}`, text: action.label,
          onClick: async () => {
            try {
              const result = action.onClick ? await action.onClick(api) : undefined;
              if (result !== false && action.close !== false) api.close();
            } catch (error) { toast(error instanceof Error ? error.message : String(error), 'error'); }
          }
        });
        footer.append(btn);
      }
    }
  };
  dialog.append(
    el('div', { class: 'modal-header' },
      el('div', {}, el('h2', { id: titleId, text: title }), subtitle ? el('p', { text: subtitle }) : null),
      dismissible ? el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close dialog', text: '×', onClick: () => api.close() }) : null
    ),
    modalToastRoot,
    el('div', { class: 'modal-scroll' }, body),
    footer
  );
  dialog.addEventListener('close', () => {
    // A success may be emitted just before this dialog closes. Preserve it in
    // the underlying dialog, or on the page, rather than losing the message.
    const destination = activeToastRoot();
    for (const notice of Array.from(modalToastRoot.children)) destination.append(notice);
    dialog.remove();
    onClose?.();
  });
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); if (dismissible) api.close(); });
  modalRoot.append(dialog);
  api.setActions(actions);
  dialog.showModal();
  return api;
}

export function confirmDialog({ title = 'Please confirm', message = '', confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, requireText = false }) {
  return new Promise((resolve) => {
    const modal = openModal({
      title,
      size: 'small',
      content: `<p class="modal-message">${esc(message)}</p>${requireText ? `<div class="form-field"><label for="confirm-text">Optional note <span class="optional">Optional</span></label><textarea id="confirm-text" rows="3" placeholder="Add a note for the audit trail"></textarea></div>` : ''}`,
      actions: [
        { label: cancelLabel, class: 'btn-secondary', onClick: () => { resolve(false); } },
        {
          label: confirmLabel, class: danger ? 'btn-danger' : 'btn-primary', close: false,
          onClick: (api) => {
            const text = $('#confirm-text', api.body)?.value?.trim() || null;
            api.close();
            resolve(requireText ? { confirmed: true, note: text } : true);
          }
        }
      ],
      onClose: () => resolve(requireText ? { confirmed: false, note: null } : false)
    });
  });
}

export function renderTable({ columns = [], rows = [], emptyTitle = 'No records found', emptyMessage = 'There are no records to display for the current selection.', rowAttrs = null, className = '' }) {
  if (!rows.length) return emptyState(emptyTitle, emptyMessage);
  return `<div class="table-wrap"><table class="data-table ${esc(className)}">
    <thead><tr>${columns.map((c) => `<th scope="col" class="${esc(c.className || '')}">${esc(c.label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row, index) => `<tr ${rowAttrs ? rowAttrs(row, index) : ''}>${columns.map((c) => `<td class="${esc(c.className || '')}">${c.render ? c.render(row, index) : esc(row[c.key] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

export function rawHtml(html) { return { __html: String(html ?? '') }; }

export function renderKeyValue(pairs, className = '') {
  return `<dl class="key-value ${esc(className)}">${pairs.map(([key, value, hint]) => {
    let rendered = '—';
    if (value && typeof value === 'object' && typeof value.__html === 'string') rendered = value.__html;
    else if (value !== null && value !== undefined && value !== '') rendered = esc(value);
    return `<div><dt>${esc(key)}</dt><dd>${rendered}${hint ? `<small>${esc(hint)}</small>` : ''}</dd></div>`;
  }).join('')}</dl>`;
}

export function renderTimeline(entries = []) {
  if (!entries.length) return emptyState('No status history', 'Status changes will appear here as staff processes this appointment.');
  const ordered = [...entries].sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
  return `<ol class="timeline">${ordered.map((entry) => `<li>
    <span class="timeline-dot" aria-hidden="true"></span>
    <div class="timeline-content"><strong>${esc(entry.event_type || entry.status || 'Update')}</strong>
      <span class="timeline-meta">${esc(entry.status || '')} · ${esc(entry.timestamp ? new Date(entry.timestamp).toLocaleString('en-US', { timeZone: 'Asia/Manila' }) : 'Timestamp not recorded')}</span>
      ${entry.remarks ? `<p>${esc(entry.remarks)}</p>` : ''}
    </div>
  </li>`).join('')}</ol>`;
}

export function downloadCSV(filename, rows, headers = null) {
  const matrix = [];
  if (headers) matrix.push(headers);
  for (const row of rows) matrix.push(Array.isArray(row) ? row : headers ? headers.map((h) => row[h]) : Object.values(row));
  const csv = matrix.map((row) => row.map(csvEscape).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printReport({ title, subtitle = '', content, preparedBy = '', standalone = false, customStyles = '' }) {
  const styles = `
    :root{color-scheme:light}*{box-sizing:border-box}body{font-family:'Poppins','Segoe UI',Arial,sans-serif;color:#16243b;margin:32px;line-height:1.5}
    header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #d62828;padding-bottom:16px;margin-bottom:24px}
    h1{font-size:22px;margin:0;color:#0a4fa0}h2{font-size:16px;color:#0a4fa0;margin:22px 0 8px;border-bottom:1px solid #e2e9f4;padding-bottom:5px}
    p,small,td,th,dd,dt{font-size:12px}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{border:1px solid #e2e9f4;padding:7px;text-align:left;vertical-align:top}
    th{background:#f5f8fd;color:#16243b}.kv{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px}.kv div{display:flex;gap:6px;border-bottom:1px solid #EDF2F7;padding:5px 0}.kv dt{font-weight:700;min-width:160px}.kv dd{margin:0}
    .muted{color:#64748b}.accent{color:#d62828}.footer{margin-top:30px;border-top:1px solid #e2e9f4;padding-top:10px;color:#64748b}
    @page{size:A4;margin:14mm}@media print{body{margin:0}.no-print{display:none}}`;
  const reportHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${styles}
${customStyles}</style></head><body>
    ${standalone ? '' : `<header><div><h1>Reliance Dialysis Center Web</h1><p>${esc(subtitle || 'Authorized record report')}</p></div><div class="muted"><strong>${esc(title)}</strong><br>${new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila' })}<br>Asia/Manila</div></header>`}
    ${content}
    ${standalone ? '' : `<p class="footer">Generated from clinic records. ${preparedBy ? `Prepared by ${esc(preparedBy)}. ` : ''}This report is not a clinical certificate.</p>`}
  </body></html>`;
  // Preview in the page avoids pop-up blockers after asynchronous data fetches.
  const modal = openModal({
    title: 'Print / Save as PDF', size: 'large',
    subtitle: 'Review the report, then choose Print or Save as PDF in your browser.',
    content: '<p class="muted">Select Save as PDF in the browser print dialog to download a PDF.</p>',
    actions: []
  });
  const frame = document.createElement('iframe');
  frame.className = 'report-preview';
  frame.title = `Preview: ${title}`;
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.srcdoc = reportHtml;
  modal.body.append(frame);
  modal.setActions([
    { label: 'Close', class: 'btn-secondary' },
    { label: 'Print / Save as PDF', class: 'btn-primary', close: false, onClick: () => {
      if (!frame.contentWindow || frame.contentDocument?.readyState !== 'complete') {
        toast('The report is still loading. Please try again.', 'error');
        return false;
      }
      frame.contentWindow.focus();
      frame.contentWindow.print();
      return false;
    } }
  ]);
}

export function renderSectionHeader({ eyebrow = '', title, subtitle = '', actions = '' }) {
  return `<div class="section-header"><div>${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}<h1>${esc(title)}</h1>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div><div class="section-actions">${actions}</div></div>`;
}

export function renderStatCard({ label, value, note = '', tone = 'blue', icon = '' }) {
  return `<article class="stat-card stat-${esc(tone)}"><div class="stat-top"><span>${esc(label)}</span>${icon ? `<span aria-hidden="true">${esc(icon)}</span>` : ''}</div><strong>${esc(value ?? 0)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</article>`;
}

export function bindRetry(container, callback) {
  const button = $('[data-retry]', container);
  if (button) button.addEventListener('click', callback);
}
