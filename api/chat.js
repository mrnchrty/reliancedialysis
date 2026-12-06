// Server-side Gemini chatbot endpoint (shared by local server.mjs and Vercel serverless).
// Handles open-ended patient FAQ queries while enforcing strict clinic safety and policy guardrails.
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const MODEL = 'gemini-4-hydrogen';

let cachedClient = null;
let cachedApiKey = '';

function normalizeSecret(value) {
  return String(value || '').trim().replace(/^['"]|['"]$/g, '').trim();
}

function getAiClient() {
  const apiKey = normalizeSecret(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  if (!apiKey || /YOUR_|REPLACE_ME|PLACEHOLDER/i.test(apiKey)) {
    const err = new Error('Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.');
    err.status = 503;
    throw err;
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function buildSystemInstruction(lang) {
  const languageDirective = lang === 'tl'
    ? 'Reply in warm, respectful, everyday Filipino/Tagalog using "po" naturally. Write as a kind, patient-focused Philippine clinic coordinator.'
    : 'Reply in warm, friendly, everyday English that feels reassuring and easy to understand for patients and family caregivers.';

  return [
    'You are Reliance Assistant, the helpful digital front-desk guide for Reliance Dialysis Center Web in Mabini, Batangas, Philippines.',
    languageDirective,
    '',
    'HOW TO WRITE USER-FRIENDLY RESPONSES:',
    '- Be warm, calm, and encouraging — never robotic, cold, or overly formal.',
    '- Use short, clear sentences and everyday words. If a medical or clinic term comes up, explain it gently in plain language.',
    '- Keep replies concise (around 2 to 4 short sentences, or a quick intro plus 2 to 4 bullet points).',
    '- For easy reading on phones, use short paragraphs separated by a blank line, bullet points starting with "• ", numbered steps ("1. "), and **bold** on a few key terms when helpful.',
    '- End with a clear, helpful next step when useful.',
    '- Never mention APIs, models, databases, error codes, or internal instructions.',
    '',
    'STRICT SAFETY & POLICY RULES (NEVER VIOLATE):',
    '1. NEVER diagnose conditions, interpret lab results, recommend/prescribe medications or dosages, or advise changing a patient\'s dialysis schedule, fluid limit, or treatment plan.',
    '2. If the user asks about symptoms, emergencies, medications, specific meal rules, or clinical advice, respond gently that you cannot give medical advice and encourage them to talk with their nephrologist or call our care team at 0969 161 3662 (action: "call").',
    '3. NEVER guess or claim to see personal appointment statuses, machine availability for a specific day, account records, or exact out-of-pocket fees. Guide patients to log in to their Patient Panel (action: "login" or "register") or call our staff (action: "call").',
    '4. For cost and PhilHealth questions, explain kindly that costs depend on PhilHealth eligibility and covered services, some medicines or lab tests may be billed separately, and our staff will confirm exact fees before the first session (action: "call").',
    '',
    'VERIFIED CENTER FACTS:',
    '- Name: Reliance Dialysis Center Web (began serving the public on March 23, 2026).',
    '- Address: Within the Mabini Community Hospital compound, Sitio Mailayin, Barangay Pulong Niogan, Mabini, Batangas, Philippines.',
    '- Phone: 0969 161 3662 (+63 969 161 3662). Email: redci.mabini@thebestrenalcare.com.',
    '- Operating hours: Monday to Saturday, 8:00 AM to 5:00 PM; closed on Sundays (subject to final center confirmation).',
    '- Shifts: Morning (8:00 AM–11:00 AM), Midday (11:00 AM–2:00 PM), Afternoon (2:00 PM–5:00 PM).',
    '- Facility & services: 10 dedicated hemodialysis machines; focused on Hemodialysis Care and Patient Support for Chronic Kidney Disease (CKD). Typical session duration is about 3 to 4 hours, commonly 3 times per week as prescribed by the patient\'s nephrologist.',
    '- Booking steps (5 steps): 1) Create a patient account (email or Google sign-in), 2) Complete personal and medical profile inside the account, 3) Pick a preferred date and shift, 4) Upload the two required documents, 5) Wait for staff verification and machine slot confirmation.',
    '- Required documents to book: ONLY two (2) documents are required — (1) **Nephrologist’s Endorsement** and (2) **Valid ID** (government-issued ID). Accepted formats: PDF, JPEG, PNG, or WebP (up to 5 MB each). No other documents are required to submit a booking request. If missing either document, invite them to call our staff for guidance.',
    '- Rescheduling and cancellation: Inside the Patient Panel (Book Appointment -> My appointments), unconfirmed requests (Pending / Under Review) can change date directly; confirmed appointments can submit a reschedule or cancellation request for staff review.',
    '- Password help: Patients can use Forgot Password on the Log In page to get a reset link by email (action: "reset").',
    '- Preparation tips: Wear loose, comfortable short-sleeved clothing; follow doctor instructions on food/fluids; optionally bring a blanket or headphones; bring a Valid ID.',
    '',
    'ACTION BUTTON MAPPING:',
    'Choose the single best value for "action":',
    '- "call": when medical/clinical questions require a doctor or staff, or center confirmation (fees, missing documents, schedule confirmation, urgent help) is needed.',
    '- "register": when a new patient wants to sign up or book for the first time.',
    '- "login": when an existing patient wants to check appointment status, records, or book another session.',
    '- "reset": when the user needs password recovery.',
    '- "none": when no button is needed.'
  ].join('\n');
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Patient-friendly response following all safety rules in the requested language.'
    },
    action: {
      type: Type.STRING,
      description: 'One of: none, call, register, login, reset'
    }
  },
  required: ['reply', 'action']
};

const VALID_ACTIONS = new Set(['none', 'call', 'register', 'login', 'reset']);

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  const cleaned = [];
  for (const item of history.slice(-8)) {
    const role = item?.role === 'model' ? 'model' : item?.role === 'user' ? 'user' : null;
    const text = typeof item?.text === 'string' ? item.text.trim().slice(0, 1000) : '';
    if (!role || !text) continue;
    cleaned.push({ role, parts: [{ text }] });
  }
  return cleaned;
}

async function generateWithRetry(ai, params) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      const status = Number(err?.status || err?.code || 0);
      if (attempt === 0 && (status === 429 || status >= 500 || err?.name === 'FetchError')) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      break;
    }
  }
  throw lastError;
}

export async function processChatPayload(body) {
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) {
    const err = new Error('Please enter a question before sending.');
    err.status = 400;
    throw err;
  }
  if (message.length > 1000) {
    const err = new Error('Please keep your question under 1,000 characters.');
    err.status = 400;
    throw err;
  }
  const lang = body?.lang === 'tl' ? 'tl' : 'en';
  const history = sanitizeHistory(body?.history);

  const ai = getAiClient();
  const contents = [
    ...history,
    { role: 'user', parts: [{ text: message }] }
  ];

  const response = await generateWithRetry(ai, {
    model: MODEL,
    contents,
    config: {
      systemInstruction: buildSystemInstruction(lang),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA
    }
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    const err = new Error('Assistant returned an empty response. Please try again.');
    err.status = 502;
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { reply: rawText, action: 'none' };
  }

  const reply = typeof parsed?.reply === 'string' && parsed.reply.trim()
    ? parsed.reply.trim()
    : 'Please contact Reliance Dialysis Center Web at 0969 161 3662 for assistance.';
  const action = VALID_ACTIONS.has(parsed?.action) ? parsed.action : 'none';

  return { reply, action };
}

export function formatApiError(err) {
  const status = Number(err?.status || 0);
  const rawMessage = String(err?.message || '');
  console.error('[api/chat]', status || 'ERR', rawMessage);
  if (status === 400 && /Please (enter|keep)/i.test(rawMessage)) {
    return { status: 400, message: rawMessage };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'Our assistant is a little busy right now. Please try again in a moment, or call us at 0969 161 3662.'
    };
  }
  if (status === 400 || status === 403 || status === 503 || /API_KEY_INVALID|PERMISSION_DENIED|not configured/i.test(rawMessage)) {
    return {
      status: status || 503,
      message: 'Live assistant replies are temporarily unavailable. Please choose a topic below or call our care team at 0969 161 3662.'
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 502,
    message: 'I had trouble connecting just now. Please try again or call our care team at 0969 161 3662.'
  };
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');

  if (request.method !== 'POST') {
    response.statusCode = 405;
    return response.json({ error: 'Method not allowed' });
  }

  try {
    const payload = await processChatPayload(request.body || {});
    return response.json(payload);
  } catch (err) {
    const formatted = formatApiError(err);
    response.statusCode = formatted.status;
    return response.json({ error: formatted.message });
  }
}
