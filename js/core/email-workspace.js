// Shared Gmail Email Workspace and Compose/Confirm Modals for Patient, Staff, and Administrator panels.
import {
  $, $$, esc, formatDate, formatDateTime, formatTime, shortId,
  inputField, textareaField, selectField, formData
} from './dom.js';
import {
  initGmailAuth, getGmailAuthState, onGmailAuthChange, googleSignIn, googleSignOut,
  fetchGmailProfile, listGmailMessages, sendGmailMessage, extractEmailAddress,
  googleSignInButtonHtml
} from './gmail.js';
import {
  toast, openModal, renderSectionHeader, renderKeyValue, validateForm,
  setFormMessage, withButton, showLoading
} from './ui.js';
import { slotDisplay } from './forms.js';

export const CLINIC_SUPPORT_EMAIL = 'redci.mabini@thebestrenalcare.com';

export function staffEmailTemplates(senderName = 'Reliance Dialysis Center Staff') {
  return [
    {
      id: 'appointment-confirmation',
      label: 'Appointment confirmation',
      subject: 'Reliance Dialysis Center — Appointment Confirmed',
      body: `Good day,\n\nYour hemodialysis appointment at Reliance Dialysis Center Web (Mabini, Batangas) has been confirmed.\n\nPlease arrive at least 15 minutes before your scheduled shift and bring your valid ID.\n\nWarm regards,\n${senderName}\nReliance Dialysis Center Web`
    },
    {
      id: 'appointment-reminder',
      label: 'Session reminder',
      subject: 'Reminder: Upcoming Hemodialysis Session — Reliance Dialysis Center',
      body: `Good day,\n\nThis is a friendly reminder regarding your upcoming hemodialysis session at Reliance Dialysis Center Web, Mabini, Batangas.\n\nIf you need to request a schedule change, please log in to your patient account or reply to this email.\n\nWarm regards,\n${senderName}\nReliance Dialysis Center Web`
    },
    {
      id: 'document-correction',
      label: 'Document update request',
      subject: 'Action Needed: Document Update — Reliance Dialysis Center',
      body: `Good day,\n\nOur care team reviewed your uploaded booking documents and needs a clearer or updated copy before confirming your schedule.\n\nPlease log in to your patient account to view the staff remarks and upload a replacement copy.\n\nWarm regards,\n${senderName}\nReliance Dialysis Center Web`
    },
    {
      id: 'records-released',
      label: 'Medical record / session released',
      subject: 'Updated Records Available — Reliance Dialysis Center',
      body: `Good day,\n\nNew dialysis session details or medical documents have been released to your patient account under My Records.\n\nPlease log in to review or download your copy.\n\nWarm regards,\n${senderName}\nReliance Dialysis Center Web`
    }
  ];
}

export function patientEmailTemplates(patientName = 'Patient', patientId = '') {
  const ref = patientId ? ` (Patient ID: ${shortId(patientId)})` : '';
  return [
    {
      id: 'schedule-inquiry',
      label: 'Schedule inquiry',
      subject: `Schedule Inquiry${ref} — ${patientName}`,
      body: `Good day Reliance Dialysis Center team,\n\nI would like to inquire about my hemodialysis schedule.\n\nPatient Name: ${patientName}${ref ? `\nPatient ID: ${shortId(patientId)}` : ''}\nDetails:\n\nThank you,\n${patientName}`
    },
    {
      id: 'document-question',
      label: 'Document verification question',
      subject: `Document Verification Question${ref} — ${patientName}`,
      body: `Good day Reliance Dialysis Center team,\n\nI am writing to follow up on my uploaded documents for booking.\n\nPatient Name: ${patientName}${ref ? `\nPatient ID: ${shortId(patientId)}` : ''}\nDetails:\n\nThank you,\n${patientName}`
    },
    {
      id: 'reschedule-followup',
      label: 'Reschedule / cancellation follow-up',
      subject: `Schedule Change Follow-Up${ref} — ${patientName}`,
      body: `Good day Reliance Dialysis Center team,\n\nI would like to follow up on a schedule change for my upcoming session.\n\nPatient Name: ${patientName}${ref ? `\nPatient ID: ${shortId(patientId)}` : ''}\nPreferred Date/Shift:\n\nThank you,\n${patientName}`
    }
  ];
}

export function appointmentEmailDraft(detail, config = {}, senderName = 'Reliance Dialysis Center Staff') {
  const a = detail?.appointment || {};
  const p = detail?.patient || {};
  const machine = detail?.machine || {};
  const ref = shortId(a.appointment_id);
  const dateStr = formatDate(a.confirmed_date || a.requested_date, true);
  const timeStr = a.confirmed_start_time
    ? `${formatTime(a.confirmed_start_time)} – ${formatTime(a.confirmed_end_time)}`
    : slotDisplay(config, a.requested_time);
  const machineCode = machine.machine_code || a.machine_snapshot?.machine_code || 'Pending assignment';

  return {
    to: p.email || '',
    subject: `Appointment #${ref} (${a.appointment_status || 'Pending'}) — Reliance Dialysis Center`,
    body: `Dear ${p.full_name || 'Patient'},\n\nHere is an update regarding your hemodialysis appointment (#${ref}) at Reliance Dialysis Center Web:\n\n- Status: ${a.appointment_status || 'Pending'}${a.is_cancelled ? ' (Cancelled)' : ''}\n- Date: ${dateStr}\n- Shift / Time: ${timeStr}\n- Assigned Machine: ${machineCode}${a.staff_remarks ? `\n- Staff Remarks: ${a.staff_remarks}` : ''}\n\nPlease log in to your patient account for full details or reply to this email if you have questions.\n\nWarm regards,\n${senderName}\nReliance Dialysis Center Web, Mabini, Batangas`
  };
}

export function patientRecordEmailDraft(patient, senderName = 'Reliance Dialysis Center Staff') {
  return {
    to: patient?.email || '',
    subject: `Reliance Dialysis Center — Message for ${patient?.full_name || 'Patient'}`,
    body: `Dear ${patient?.full_name || 'Patient'},\n\n\n\nWarm regards,\n${senderName}\nReliance Dialysis Center Web, Mabini, Batangas`
  };
}

// Explicit user confirmation before sending any email through Gmail.
export function confirmSendEmailDialog({ to, subject, body }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    openModal({
      title: 'Confirm sending email',
      subtitle: 'This will send an email from your connected Google account.',
      size: 'medium',
      content: `<div class="email-confirm-preview">
        ${renderKeyValue([
          ['To', to],
          ['Subject', subject]
        ])}
        <div class="email-confirm-body"><small>Message preview</small><pre>${esc(body)}</pre></div>
      </div>`,
      actions: [
        { label: 'Cancel', class: 'btn-secondary', onClick: () => finish(false) },
        {
          label: 'Send email', class: 'btn-primary', close: false,
          onClick: (api) => {
            finish(true);
            api.close();
          }
        }
      ],
      onClose: () => finish(false)
    });
  });
}

export async function openComposeEmailModal({
  to = '',
  subject = '',
  body = '',
  recipients = [],
  templates = [],
  replyContext = null,
  onSent = null
} = {}) {
  await initGmailAuth().catch(() => null);
  let draft = { to, subject, body };

  const modal = openModal({
    title: replyContext ? 'Reply via Gmail' : 'Compose email',
    subtitle: 'Send email directly from your connected Gmail account.',
    size: 'medium',
    content: '',
    actions: []
  });

  function renderModalContent() {
    const authState = getGmailAuthState();
    if (authState.needsAuth) {
      modal.setContent(`
        <div class="email-auth-box">
          <p>Connect your Google account to send emails through Gmail. You will be asked to confirm before any email is sent.</p>
          <div class="email-auth-action">${googleSignInButtonHtml({ label: 'Sign in with Google', attrs: 'data-modal-google-signin' })}</div>
          <p class="field-hint" id="modal-gmail-err" aria-live="polite"></p>
        </div>
      `);
      modal.setActions([{ label: 'Close', class: 'btn-secondary' }]);
      $('[data-modal-google-signin]', modal.body)?.addEventListener('click', async (event) => {
        const btn = event.currentTarget;
        btn.disabled = true;
        try {
          await googleSignIn();
          toast('Connected to Gmail.', 'success');
          renderModalContent();
        } catch (error) {
          btn.disabled = false;
          const errNode = $('#modal-gmail-err', modal.body);
          if (errNode) errNode.textContent = error.message;
          toast(error.message, 'error');
        }
      });
      return;
    }

    const recipientOptions = recipients
      .filter((r) => r.email)
      .map((r) => ({ value: r.email, label: `${r.name} (${r.email})` }));
    const templateOptions = templates.map((t) => ({ value: t.id, label: t.label }));

    modal.setContent(`
      <form id="compose-email-form" novalidate>
        <div class="form-grid">
          ${recipientOptions.length && !replyContext
            ? selectField({ name: 'quick_recipient', label: 'Quick-select recipient', options: recipientOptions, value: recipientOptions.some((o) => o.value === draft.to) ? draft.to : '', required: false, placeholder: 'Choose a contact or enter below', className: 'span-2' })
            : ''}
          ${templateOptions.length && !replyContext
            ? selectField({ name: 'template_id', label: 'Email template', options: templateOptions, required: false, placeholder: 'Optional clinic template', className: 'span-2' })
            : ''}
          ${inputField({ name: 'to', label: 'To', type: 'email', value: draft.to, required: true, placeholder: 'recipient@example.com', className: 'span-2' })}
          ${inputField({ name: 'subject', label: 'Subject', value: draft.subject, required: true, placeholder: 'Email subject', className: 'span-2' })}
          ${textareaField({ name: 'body', label: 'Message', value: draft.body, required: true, rows: 7, placeholder: 'Write your message…', className: 'span-2' })}
        </div>
        <p class="field-hint">Signed in as <strong>${esc(authState.user?.email || 'Google user')}</strong>. You will confirm recipient and message content before sending.</p>
      </form>
    `);

    modal.setActions([
      { label: 'Cancel', class: 'btn-secondary' },
      {
        label: 'Review & send', class: 'btn-primary', close: false,
        onClick: async () => {
          const form = $('#compose-email-form', modal.body);
          if (!validateForm(form)) return false;
          const data = formData(form);
          draft = {
            to: String(data.to || '').trim(),
            subject: String(data.subject || '').trim(),
            body: String(data.body || '').trim()
          };
          const confirmed = await confirmSendEmailDialog(draft);
          if (!confirmed) return false;
          const sendBtn = modal.footer.querySelector('.btn-primary');
          await withButton(sendBtn, async () => {
            try {
              await sendGmailMessage({
                ...draft,
                replyToMessageId: replyContext?.messageIdHeader || '',
                references: replyContext?.references || '',
                threadId: replyContext?.threadId || ''
              });
              toast(`Email sent to ${draft.to}.`, 'success');
              modal.close();
              if (onSent) await onSent();
            } catch (error) {
              if (error?.needsAuth) {
                toast(error.message, 'error');
                renderModalContent();
              } else {
                setFormMessage(form, error.message || 'Unable to send email.', 'error');
              }
            }
          }, { label: 'Sending…' }).catch(() => null);
          return false;
        }
      }
    ]);

    const form = $('#compose-email-form', modal.body);
    $('[name="quick_recipient"]', form)?.addEventListener('change', (e) => {
      const toInput = $('[name="to"]', form);
      if (toInput && e.target.value) toInput.value = e.target.value;
    });
    $('[name="template_id"]', form)?.addEventListener('change', (e) => {
      const tpl = templates.find((t) => t.id === e.target.value);
      if (!tpl) return;
      const subjInput = $('[name="subject"]', form);
      const bodyInput = $('[name="body"]', form);
      if (subjInput) subjInput.value = tpl.subject;
      if (bodyInput) bodyInput.value = tpl.body;
    });
  }

  renderModalContent();
  return modal;
}

export async function renderEmailWorkspace(container, api, {
  eyebrow = 'Workspace',
  recipients = [],
  templates = [],
  defaultRecipient = ''
} = {}) {
  showLoading(container, 'Initializing Gmail integration…');
  try {
    await initGmailAuth();
  } catch (error) {
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow, title: 'Email', subtitle: 'Connect Gmail to read and send emails.' })}
      <div class="state-card state-error"><span class="state-icon">!</span><h3>Gmail setup unavailable</h3><p>${esc(error.message)}</p></div>`;
    return;
  }

  const state = {
    folder: 'INBOX',
    search: '',
    messages: [],
    selectedId: null,
    profileEmail: '',
    loading: false,
    error: ''
  };

  async function loadMessages() {
    const authState = getGmailAuthState();
    if (authState.needsAuth) return;
    state.loading = true;
    state.error = '';
    render();
    try {
      const labelIds = state.folder === 'ALL' ? [] : [state.folder];
      const [profile, messages] = await Promise.all([
        state.profileEmail ? Promise.resolve({ emailAddress: state.profileEmail }) : fetchGmailProfile().catch(() => null),
        listGmailMessages({ query: state.search, maxResults: 15, labelIds })
      ]);
      if (profile?.emailAddress) state.profileEmail = profile.emailAddress;
      state.messages = messages;
      if (!messages.some((m) => m.id === state.selectedId)) {
        state.selectedId = messages[0]?.id || null;
      }
    } catch (error) {
      state.error = error.message || 'Unable to load Gmail messages.';
      if (error?.needsAuth) toast(state.error, 'error');
    } finally {
      state.loading = false;
      render();
    }
  }

  function renderAuthGate() {
    container.innerHTML = `
      ${renderSectionHeader({ eyebrow, title: 'Email', subtitle: 'Read correspondence and send clinic emails directly through Gmail.' })}
      <section class="card email-connect-card">
        <div class="email-connect-body">
          <h2>Connect your Google account</h2>
          <p>Sign in with Google to view inbox messages, search correspondence, and send emails to ${api.role === 'patient' ? 'the clinic' : 'patients'} with confirmation before sending.</p>
          <div class="email-auth-action">
            ${googleSignInButtonHtml({ label: 'Sign in with Google', attrs: 'id="gmail-signin-btn"' })}
          </div>
          <p class="field-hint">Your Google access token is kept only in memory for this session and is cleared when you disconnect or sign out.</p>
        </div>
      </section>`;

    $('#gmail-signin-btn', container)?.addEventListener('click', async (event) => {
      const btn = event.currentTarget;
      btn.disabled = true;
      try {
        await googleSignIn();
        toast('Gmail connected.', 'success');
        await loadMessages();
      } catch (error) {
        btn.disabled = false;
        toast(error.message || 'Unable to connect Gmail.', 'error');
      }
    });
  }

  function renderWorkspace() {
    const authState = getGmailAuthState();
    const emailAddr = state.profileEmail || authState.user?.email || 'Connected Google account';
    const selected = state.messages.find((m) => m.id === state.selectedId) || null;
    const folders = [
      ['INBOX', 'Inbox'],
      ['SENT', 'Sent'],
      ['ALL', 'All mail']
    ];

    const listHtml = state.loading
      ? '<div class="email-list-state"><span class="spinner"></span><p>Loading messages from Gmail…</p></div>'
      : state.error
        ? `<div class="email-list-state"><p class="field-hint">${esc(state.error)}</p></div>`
        : !state.messages.length
          ? '<div class="email-list-state"><p class="muted">No messages found for this folder or search.</p></div>'
          : `<div class="email-thread-list">${state.messages.map((m) => {
              const active = m.id === state.selectedId;
              const party = state.folder === 'SENT' ? `To: ${m.to}` : m.from;
              return `<button type="button" class="email-thread-item${active ? ' is-selected' : ''}${m.isUnread ? ' is-unread' : ''}" data-email-select="${esc(m.id)}">
                <div class="email-thread-top"><strong>${esc(party)}</strong><small>${esc(formatDateTime(m.internalDate || m.date))}</small></div>
                <div class="email-thread-subject">${m.isUnread ? '<span class="email-unread-dot" aria-label="Unread"></span>' : ''}${esc(m.subject)}</div>
                <div class="email-thread-snippet">${esc(m.snippet)}</div>
              </button>`;
            }).join('')}</div>`;

    const detailHtml = selected
      ? `<div class="email-reader">
          <div class="email-reader-head">
            <div>
              <h3>${esc(selected.subject)}</h3>
              <div class="email-reader-meta">
                <div><strong>From:</strong> ${esc(selected.from)}</div>
                <div><strong>To:</strong> ${esc(selected.to)}</div>
                <div><strong>Date:</strong> ${esc(formatDateTime(selected.internalDate || selected.date))}</div>
              </div>
            </div>
            <div class="inline-actions">
              <button type="button" class="btn btn-primary btn-small" data-email-reply>Reply</button>
            </div>
          </div>
          <div class="email-reader-body">${esc(selected.bodyText)}</div>
        </div>`
      : '<div class="email-reader-empty"><p class="muted">Select an email from the list to read its message.</p></div>';

    container.innerHTML = `
      ${renderSectionHeader({
        eyebrow,
        title: 'Email',
        subtitle: `Connected as ${emailAddr}`,
        actions: `<button type="button" class="btn btn-primary" data-email-compose>Compose email</button><button type="button" class="btn btn-secondary" data-email-refresh>Refresh</button><button type="button" class="btn btn-ghost" data-email-disconnect>Disconnect Google</button>`
      })}
      <div class="panel-stack">
        <section class="card email-toolbar-card">
          <div class="email-toolbar">
            <div class="appt-pills" role="group" aria-label="Email folders">
              ${folders.map(([id, label]) => `<button type="button" class="appt-pill${state.folder === id ? ' is-active' : ''}" data-email-folder="${id}">${esc(label)}</button>`).join('')}
            </div>
            <form id="email-search-form" class="email-search-form">
              <input id="email-search-input" class="appt-search" type="search" placeholder="Search Gmail (e.g. patient name, appointment, from:…)" value="${esc(state.search)}" aria-label="Search Gmail messages" />
              <button type="submit" class="btn btn-secondary btn-small">Search</button>
            </form>
          </div>
        </section>
        <div class="email-split">
          <section class="card email-list-card">${listHtml}</section>
          <section class="card email-detail-card">${detailHtml}</section>
        </div>
      </div>`;

    $('[data-email-compose]', container)?.addEventListener('click', () => {
      openComposeEmailModal({
        to: defaultRecipient,
        recipients,
        templates,
        onSent: loadMessages
      });
    });
    $('[data-email-refresh]', container)?.addEventListener('click', (e) => {
      withButton(e.currentTarget, loadMessages, { label: 'Refreshing…' });
    });
    $('[data-email-disconnect]', container)?.addEventListener('click', async () => {
      await googleSignOut();
      state.messages = [];
      state.profileEmail = '';
      state.selectedId = null;
      toast('Disconnected Google account.', 'info');
      render();
    });
    $$('[data-email-folder]', container).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.folder = btn.dataset.emailFolder;
        loadMessages();
      });
    });
    $('#email-search-form', container)?.addEventListener('submit', (e) => {
      e.preventDefault();
      state.search = $('#email-search-input', container)?.value || '';
      loadMessages();
    });
    $$('[data-email-select]', container).forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedId = btn.dataset.emailSelect;
        render();
      });
    });
    $('[data-email-reply]', container)?.addEventListener('click', () => {
      if (!selected) return;
      const replyTo = selected.isSent ? extractEmailAddress(selected.to) : extractEmailAddress(selected.from);
      const replySubject = /^re:/i.test(selected.subject) ? selected.subject : `Re: ${selected.subject}`;
      openComposeEmailModal({
        to: replyTo,
        subject: replySubject,
        body: `\n\n--- On ${selected.date || formatDateTime(selected.internalDate)}, ${selected.from} wrote ---\n${selected.bodyText}`,
        recipients,
        templates,
        replyContext: {
          messageIdHeader: selected.messageIdHeader,
          references: selected.references,
          threadId: selected.threadId
        },
        onSent: loadMessages
      });
    });
  }

  function render() {
    if (!document.body.contains(container)) return;
    const authState = getGmailAuthState();
    if (authState.needsAuth) renderAuthGate();
    else renderWorkspace();
  }

  const unsub = onGmailAuthChange((authState) => {
    if (!document.body.contains(container)) {
      unsub();
      return;
    }
    if (authState.needsAuth) render();
  });

  if (getGmailAuthState().needsAuth) render();
  else await loadMessages();
}
