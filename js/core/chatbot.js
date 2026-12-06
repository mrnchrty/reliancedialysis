// Static FAQ assistant. It never diagnoses, prescribes, or recommends treatment changes. Answers follow the selected language (en or tl).
import { $, $$, esc, el } from './dom.js';
import { t, getLang, applyTranslations } from './i18n.js';
import { patientChatAnswer } from './patient-chat-help.js';

const REGISTER_HREF = '/public/auth.html?mode=register&redirect=%2Fpatient%2F';
const LOGIN_BOOK_HREF = '/public/auth.html?mode=login&redirect=%2Fpatient%2F';
const CALL_HREF = 'tel:+639691613662';
const CHATBOT_LOGO_SRC = '/public/assets/aistudio/reliance-mark_8bc95005.png';

// Quick topics and action buttons are built per language.
const topicsFor = (lang) => [
  { label: t('chat.topic_docs', lang), question: t('chat.q_documents_text', lang) },
  { label: t('chat.topic_book', lang), question: t('chat.q_booking_text', lang) },
  { label: t('chat.topic_shifts', lang), question: lang === 'tl' ? 'Ano ang mga available na shift?' : 'What are the available shifts?' },
  { label: t('chat.topic_hours', lang), question: lang === 'tl' ? 'Ano ang oras at lokasyon ng center?' : 'What are your hours and location?' }
];
const callAction = (lang) => ({ label: t('chat.act_call', lang), href: CALL_HREF });
const registerAction = (lang) => ({ label: t('chat.act_register_book', lang), href: REGISTER_HREF });
const loginBookAction = (lang) => ({ label: t('chat.act_login_book', lang), href: LOGIN_BOOK_HREF });

// Typo tolerance: one-letter mistakes (including swapped letters) in keywords of 5+ letters are corrected before matching.
const TYPO_KEYWORDS = ['appointment', 'schedule', 'document', 'documents', 'booking', 'register', 'password', 'dialysis', 'hemodialysis', 'philhealth', 'hours', 'contact', 'medicine', 'prescription', 'nephrologist', 'endorsement', 'identification', 'treatment', 'session', 'location', 'address', 'reschedule', 'cancel', 'shift', 'shifts'];

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function correctTypos(q) {
  return q.split(/([^a-z]+)/).map((token) => {
    if (token.length < 5 || !/^[a-z]+$/.test(token) || TYPO_KEYWORDS.includes(token)) return token;
    const match = TYPO_KEYWORDS.find((k) => editDistance(token, k) <= 1);
    return match || token;
  }).join('');
}

// Ordered rules: the first match wins. Medical refusal comes first, then Reliance workflows, then general education, then the fallback.
const RULES = [
  // 1. Medical refusal (identity and safety)
  {
    test: /(diagnos|symptom|\bpain\b|\bdos(e|age)\b|prescrib|medicin|medication|what should i (eat|take|do)|gamot|reseta|sakit)/,
    reply: (lang) => ({ text: t('chat.ans_medical', lang), action: callAction(lang), quickTopics: topicsFor(lang) })
  },
  // 2. Scope and capability questions
  {
    test: /(what can you (do|help)|who are you|are you a (bot|robot|ai|human|doctor|nurse)|^\s*help( me)?\s*[?.!]*\s*$)/,
    reply: (lang) => ({ text: t('chat.ans_scope', lang), action: null, quickTopics: topicsFor(lang) })
  },
  // 3. Why documents are needed (English & Tagalog)
  {
    test: /(\bwhy\b|necessar|reason|bakit).*(document|dokumento|upload|endorsement|identification|valid id)|(document|dokumento|upload|endorsement|identification|valid id).*(\bwhy\b|necessar|reason|bakit)/,
    reply: (lang) => ({
      text: t('chat.ans_why', lang),
      action: callAction(lang)
    })
  },
  // 4. Missing or incomplete documents (English & Tagalog)
  {
    test: /(don'?t have|do not have|dont have|missing|incomplete|without|lost|no copy|kulang|wala ako|nawala).*(document|dokumento|endorsement|identification|valid id|file|copy|requirement)|(document|dokumento|endorsement|identification|valid id|requirement).*(don'?t have|do not have|dont have|missing|incomplete|without|lost|kulang|wala)/,
    reply: (lang) => ({
      text: t('chat.ans_missing', lang),
      action: callAction(lang)
    })
  },
  // 5. Account-specific questions go to log in or register
  {
    test: /(status|track|my appointment|my record|my session|lab result|my document)/,
    reply: (lang) => ({
      text: t('chat.ans_login', lang),
      action: { label: t('chat.act_register_login', lang), href: REGISTER_HREF }
    })
  },
  // 6. Required documents (Nephrologist's Endorsement and Valid ID only)
  {
    test: /(document|dokumento|requirements?|need to upload|upload.*need|kailangan.*i-upload|endorsement|valid id|identification|abstract|blood typ)/,
    reply: (lang) => ({
      text: t('chat.ans_docs', lang),
      action: registerAction(lang)
    })
  },
  // 7. Cost and coverage: staff confirms, since coverage is not stated here
  {
    test: /(\bcost|\bprice|\bpay|\bmoney|\bfree\b|philhealth|\bfees?\b|how much|magkano|bayad|libre)/,
    reply: (lang) => ({
      text: t('chat.ans_cost', lang),
      action: callAction(lang)
    })
  },
  // 8. Reschedule or cancellation
  {
    test: /(resched|cancel|change date|move.*(appointment|schedule)|kansela|palit.*(petsa|schedule))/,
    reply: (lang) => ({
      text: t('chat.ans_reschedule', lang),
      action: loginBookAction(lang)
    })
  },
  // 9. Shifts and time slots
  {
    test: /(\bshifts?\b|time ?slots?|morning|midday|afternoon|anong oras.*shift|ilang shift)/,
    reply: (lang) => ({
      text: t('chat.ans_shifts', lang),
      action: registerAction(lang)
    })
  },
  // 10. Next session and booking again
  {
    test: /(next session|upcoming session|book again|next appointment|next dialysis|automatic|susunod na (session|appointment))/,
    reply: (lang) => ({
      text: t('chat.ans_next', lang),
      action: loginBookAction(lang)
    })
  },
  // 11. Booking steps (targeted so nuanced appointment questions can reach Gemini AI)
  {
    test: /^(how (do i|can i|to) book|steps to book|paano (po )?mag[- ]?book|book an? appointment|create( an)? account|register)|(\bhow to book\b|\bhow do i book\b|\bpaano mag[- ]?book\b|\bcreate an? account\b|\bsteps to book\b)/,
    reply: (lang) => ({
      text: t('chat.ans_booking', lang),
      action: registerAction(lang)
    })
  },
  // 12. Password reset
  {
    test: /(password|forgot|reset|\blog ?in\b|login)/,
    reply: (lang) => ({
      text: t('chat.ans_password', lang),
      action: { label: t('chat.act_reset', lang), href: '/public/auth.html?mode=forgot' }
    })
  },
  // 13. Hours, location, and contact
  {
    test: /(hour|oras|sarado|bukas ba|\bopen\b|sunday|monday|operating|contact|email|phone|address|location|saan)/,
    reply: (lang) => ({
      text: t('chat.ans_hours', lang),
      action: callAction(lang)
    })
  },
  // 12. General education: hemodialysis scope
  {
    test: /((only|just|other|\bacute\b|\baki\b).*(dialysis|hemodialysis)|(dialysis|hemodialysis).*(only|just|other|\bacute\b|\baki\b))/,
    reply: (lang) => ({
      text: t('chat.ans_hdonly', lang),
      action: null
    })
  },
  // 13. General education: what dialysis is
  {
    test: /((what is|how does|how do)\b.*(hemo)?dialysis|(hemo)?dialysis work)/,
    reply: (lang) => ({
      text: t('chat.ans_dialysis', lang),
      action: null
    })
  },
  // 14. General education: CKD
  {
    test: /(\bckd\b|chronic kidney|kidney failure|stage 5)/,
    reply: (lang) => ({
      text: t('chat.ans_ckd', lang),
      action: null
    })
  },
  // 15. General education: session duration
  {
    test: /(how long|how many hours|duration|how much time)/,
    reply: (lang) => ({
      text: t('chat.ans_duration', lang),
      action: null
    })
  },
  // 16. General education: long-term care with a nephrologist
  {
    test: /((nephrologist|doctor).*(remain|stay|heal|cure|forever|until)|(remain|stay|heal|cure).*(nephrologist|doctor))/,
    reply: (lang) => ({
      text: t('chat.ans_nephro', lang),
      action: null
    })
  },
  // 17. General education: diet
  {
    test: /(\beat\b|food|kain|pagkain|diet|drink|fluid|sodium|potassium|phosphorus)/,
    reply: (lang) => ({
      text: t('chat.ans_diet', lang),
      action: null
    })
  },
  // 18. General education: common after-session effects
  {
    test: /(irritable|itchy|tired|side effect|dizzy|headache)/,
    reply: (lang) => ({
      text: t('chat.ans_side', lang),
      action: callAction(lang)
    })
  },
  // 19. General education: preparing for treatment
  {
    test: /(prepar|what to wear|what to bring|\bbring\b)/,
    reply: (lang) => ({
      text: t('chat.ans_prep', lang),
      action: null
    })
  },
  // 20. Safety and sanitation: staff confirms details
  {
    test: /(safety|\bsafe\b|clean|sanitiz|hygiene|\btrust\b|infection)/,
    reply: (lang) => ({
      text: t('chat.ans_safety', lang),
      action: callAction(lang)
    })
  },
  // 21. Conversational fillers: only reached when no topic matched above
  {
    test: /\b(hello|hi|hey|good morning|good afternoon|good evening|kumusta|magandang (umaga|hapon|gabi))\b/,
    reply: (lang) => ({
      text: t('chat.ans_hello', lang),
      action: null,
      quickTopics: topicsFor(lang)
    })
  },
  {
    test: /\b(thank|thanks|ty|salamat)\b/,
    reply: (lang) => ({
      text: t('chat.ans_thanks', lang),
      action: null
    })
  },
  {
    test: /\b(bye|goodbye|see you|paalam)\b/,
    reply: (lang) => ({
      text: t('chat.ans_bye', lang),
      action: null
    })
  }
];

const resetAction = (lang) => ({ label: t('chat.act_reset', lang), href: '/public/auth.html?mode=forgot' });

function resolveAction(actionKey, lang) {
  switch (actionKey) {
    case 'call': return callAction(lang);
    case 'register': return registerAction(lang);
    case 'login': return loginBookAction(lang);
    case 'reset': return resetAction(lang);
    default: return null;
  }
}

function answerFor(text, lang = getLang()) {
  const q = correctTypos(String(text || '').toLowerCase().trim());
  for (const rule of RULES) {
    if (rule.test.test(q)) return rule.reply(lang);
  }
  return null;
}

async function askGemini(message, lang, history) {
  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, lang, history })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(payload?.error || '');
    err.status = response.status;
    throw err;
  }
  return {
    text: String(payload.reply || '').trim() || t('chat.ans_fallback', lang),
    action: resolveAction(payload.action, lang)
  };
}

function appendInlineFormatted(target, line) {
  const parts = String(line || '').split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      target.append(el('strong', { text: part.slice(2, -2) }));
    } else if (part) {
      target.append(document.createTextNode(part));
    }
  }
}

function renderBotContent(bubble, text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  let listEl = null;
  let listTag = '';
  let paraEl = null;

  const closeList = () => { listEl = null; listTag = ''; };
  const closePara = () => { paraEl = null; };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      closePara();
      continue;
    }
    const bulletMatch = line.match(/^(?:•|-|\*)\s+(.*)$/);
    const numMatch = line.match(/^\d+\.\s+(.*)$/);
    if (bulletMatch || numMatch) {
      closePara();
      const neededTag = bulletMatch ? 'ul' : 'ol';
      if (!listEl || listTag !== neededTag) {
        listTag = neededTag;
        listEl = el(neededTag, { class: 'chatbot-list' });
        bubble.append(listEl);
      }
      const li = el('li');
      appendInlineFormatted(li, (bulletMatch || numMatch)[1]);
      listEl.append(li);
      continue;
    }

    closeList();
    if (!paraEl) {
      paraEl = el('p', { class: 'chatbot-para' });
      bubble.append(paraEl);
    } else {
      paraEl.append(document.createElement('br'));
    }
    appendInlineFormatted(paraEl, line);
  }
}

export function renderChatbot(container, { onNavigate = null, compact = false, patientMode = false } = {}) {
  if (!(container instanceof Element)) return null;
  container.className = `chatbot ${compact ? 'chatbot-compact' : ''}`;
  container.innerHTML = `
    <button type="button" class="chatbot-toggle" aria-expanded="false" data-i18n-attr="aria-label:chat.open_aria"><span class="chatbot-toggle-logo" aria-hidden="true"><img src="${CHATBOT_LOGO_SRC}" alt="" /></span><span class="chatbot-toggle-label" data-i18n="chat.toggle"></span></button>
    <section class="chatbot-panel" hidden data-i18n-attr="aria-label:chat.panel_aria">
      <header><div class="chatbot-header-brand"><span class="chatbot-header-logo" aria-hidden="true"><img src="${CHATBOT_LOGO_SRC}" alt="" /></span><div><strong class="chatbot-title"><span aria-hidden="true" style="height:8px; width:8px; background-color:#22c55e; border-radius:50%; display:inline-block; margin-right:6px; box-shadow: 0 0 0 2px rgba(34,197,94,0.3);"></span><span data-i18n="chat.title"></span></strong><small data-i18n="chat.subtitle"></small></div></div><div class="chatbot-header-actions"><button type="button" class="icon-btn chatbot-reset" data-i18n-attr="aria-label:chat.clear_aria;title:chat.clear_aria">↺</button><button type="button" class="icon-btn chatbot-close" data-i18n-attr="aria-label:chat.close_aria">×</button></div></header>
      ${patientMode ? '<p class="chatbot-privacy" data-i18n="chat.patient_privacy"></p>' : ''}
      <div class="chatbot-messages" aria-live="polite"></div>
      <div class="chatbot-quick">
        <button type="button" data-question-key="chat.q_booking_text" data-i18n="chat.q_booking"></button>
        <button type="button" data-question-key="chat.q_documents_text" data-i18n="chat.q_documents"></button>
        <button type="button" data-question-key="chat.q_status_text" data-i18n="chat.q_status"></button>
        <button type="button" data-question-key="chat.q_medical_text" data-i18n="chat.q_medical"></button>
      </div>
      <form class="chatbot-input"><label class="sr-only" for="chatbot-question" data-i18n="chat.input_label"></label><input id="chatbot-question" type="text" data-i18n-attr="placeholder:chat.placeholder" autocomplete="off" /><button type="submit" class="btn btn-primary" data-i18n-attr="aria-label:chat.send_aria" data-i18n="chat.send"></button></form>
    </section>`;
  applyTranslations(container);
  const toggle = $('.chatbot-toggle', container);
  const panel = $('.chatbot-panel', container);
  const messages = $('.chatbot-messages', container);
  const form = $('.chatbot-input', container);
  const input = $('#chatbot-question', container);
  const sendBtn = $('button[type="submit"]', form);
  const close = () => { panel.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };

  let lastAction = null;
  let inFlight = false;
  let conversationHistory = [];
  const AFFIRMATIVE = /^(yes|yeah|yep|yup|sure|ok|okay|oo|opo|sige)[.!]?$/i;

  function pushHistory(role, text) {
    if (!text) return;
    conversationHistory.push({ role, text: String(text).slice(0, 1000) });
    if (conversationHistory.length > 10) {
      conversationHistory = conversationHistory.slice(-10);
    }
  }

  function appendBot(text, { action = null, quickTopics = null } = {}) {
    lastAction = action;
    const wrap = el('div', { class: 'bot-message-wrap' });
    const avatar = el('div', { class: 'bot-avatar', 'aria-hidden': 'true' }, el('img', { src: CHATBOT_LOGO_SRC, alt: '' }));
    const bot = el('div', { class: 'chatbot-bot' });
    renderBotContent(bot, text);
    wrap.append(avatar, bot);
    messages.append(wrap);
    if (action) {
      // Indented so the button lines up with the message text, not the avatar.
      const actionWrap = el('div', { class: 'bot-message-wrap', style: { marginLeft: '34px' } });
      actionWrap.append(el('button', {
        type: 'button', class: 'chatbot-action', text: action.label,
        onClick: () => {
          if (action.href) location.href = action.href;
          else if (action.section && onNavigate) { close(); onNavigate(action.section); }
          else close();
        }
      }));
      messages.append(actionWrap);
    }
    if (Array.isArray(quickTopics) && quickTopics.length) {
      const topicWrap = el('div', { class: 'chatbot-topics' });
      for (const topic of quickTopics) {
        topicWrap.append(el('button', {
          type: 'button',
          class: 'chatbot-topic-chip',
          text: topic.label,
          onClick: () => {
            if (topic.question) addQuestion(topic.question);
            else if (topic.href) location.href = topic.href;
          }
        }));
      }
      messages.append(topicWrap);
    }
    messages.scrollTop = messages.scrollHeight;
  }

  async function addQuestion(question) {
    const clean = String(question || '').trim();
    if (!clean || inFlight) return;
    const lang = getLang();
    inFlight = true;
    sendBtn.disabled = true;

    messages.append(el('p', { class: 'chatbot-user', text: clean }));
    const typing = el('div', { class: 'bot-message-wrap' },
      el('div', { class: 'bot-avatar', 'aria-hidden': 'true' }, el('img', { src: CHATBOT_LOGO_SRC, alt: '' })),
      el('div', { class: 'chatbot-bot chatbot-typing', 'aria-label': t('chat.typing', lang) },
        el('span', { class: 'typing-dots', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))
      )
    );
    messages.append(typing);
    messages.scrollTop = messages.scrollHeight;

    try {
      let answer = null;
      if (AFFIRMATIVE.test(clean)) {
        answer = lastAction
          ? { text: t('chat.affirm_action', lang), action: lastAction }
          : (conversationHistory.length ? null : { text: t('chat.affirm_none', lang), action: null, quickTopics: topicsFor(lang) });
      } else {
        answer = patientMode ? patientChatAnswer(clean, lang) : answerFor(clean, lang);
        if (patientMode && !answer) {
          const general = answerFor(clean, lang);
          // Public FAQ actions should not send an already signed-in patient back to registration.
          if (general && ![REGISTER_HREF, LOGIN_BOOK_HREF].includes(general.action?.href)) answer = general;
        }
      }

      if (answer) {
        await new Promise((resolve) => setTimeout(resolve, 260));
      } else if (patientMode) {
        answer = { text: lang === 'tl' ? 'Hindi ko po masagot iyan nang tiyak. Para sa tulong sa inyong account o medikal na usapin, makipag-ugnayan po sa clinic. Huwag maglagay ng pribadong detalye rito.' : 'I cannot answer that reliably. Please contact the clinic for help with your account or medical concerns. Do not enter private details here.', action: callAction(lang) };
      } else {
        answer = await askGemini(clean, lang, conversationHistory);
      }

      typing.remove();
      pushHistory('user', clean);
      pushHistory('model', answer.text);
      appendBot(answer.text, { action: answer.action, quickTopics: answer.quickTopics });
    } catch (error) {
      typing.remove();
      const isInputError = error?.status === 400 && /Please (enter|keep)/i.test(error?.message || '');
      appendBot(
        isInputError ? error.message : t('chat.ans_ai_unavailable', lang),
        isInputError ? {} : { action: callAction(lang), quickTopics: topicsFor(lang) }
      );
    } finally {
      inFlight = false;
      sendBtn.disabled = false;
      if (!panel.hidden) input.focus();
    }
  }

  function resetChat() {
    lastAction = null;
    conversationHistory = [];
    messages.innerHTML = '';
    const lang = getLang();
    appendBot(patientMode ? (lang === 'tl' ? 'Matutulungan ko po kayo sa paggamit ng inyong patient account. Hindi ko nakikita ang inyong personal na records; huwag maglagay ng pribadong detalye dito.' : 'I can help you use your patient account. I cannot see your personal records; please do not enter private details here.') : t('chat.ans_greeting', lang), { quickTopics: topicsFor(lang) });
  }

  // The greeting shows whenever the transcript is empty. Closing and reopening keeps the transcript, so it does not repeat.
  const open = () => {
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    if (!messages.children.length) {
      const lang = getLang();
      appendBot(patientMode ? (lang === 'tl' ? 'Matutulungan ko po kayo sa paggamit ng inyong patient account. Hindi ko nakikita ang inyong personal na records; huwag maglagay ng pribadong detalye dito.' : 'I can help you use your patient account. I cannot see your personal records; please do not enter private details here.') : t('chat.ans_greeting', lang), { quickTopics: topicsFor(lang) });
    }
    input.focus();
  };

  toggle.addEventListener('click', () => panel.hidden ? open() : close());
  $('.chatbot-close', container).addEventListener('click', close);
  $('.chatbot-reset', container).addEventListener('click', () => {
    if (!inFlight) resetChat();
    input.focus();
  });
  // Quick questions are sent in the current language, so the matcher answers in that language too.
  $$('[data-question-key]', container).forEach((button) => button.addEventListener('click', () => addQuestion(t(button.dataset.questionKey, getLang()))));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || inFlight) return;
    input.value = '';
    addQuestion(question);
  });
  // A language switch restarts the transcript in the new language, so no message stays in the old one.
  window.addEventListener('reliance:langchange', () => {
    applyTranslations(container);
    lastAction = null;
    conversationHistory = [];
    messages.innerHTML = '';
    if (!panel.hidden) {
      const lang = getLang();
      appendBot(patientMode ? (lang === 'tl' ? 'Matutulungan ko po kayo sa paggamit ng inyong patient account. Hindi ko nakikita ang inyong personal na records; huwag maglagay ng pribadong detalye dito.' : 'I can help you use your patient account. I cannot see your personal records; please do not enter private details here.') : t('chat.ans_greeting', lang), { quickTopics: topicsFor(lang) });
    }
  });
  return { open, close, ask: addQuestion };
}
