// Language switch for public pages and the chatbot. Choice is saved in localStorage.
// Approved center copy (mission, vision, About, Services, How to Book steps) is not in this dictionary and stays in English.

const STORAGE_KEY = 'reliance-lang';

export const STRINGS = {
  en: {
    'nav.home': 'Home',
    'nav.about': 'About',
    'nav.services': 'Services',
    'nav.login': 'Login',
    'nav.login_create': 'Login / Create account',
    'hero.book_now': 'Book your appointment now',
    'hero.learn_more': 'Learn more',
    'footer.hours_note': 'Operating hours and capacity are subject to final center confirmation.',
    'lang.label': 'Language',
    'lang.en': 'EN',
    'lang.tl': 'TL',
    'chat.toggle': 'Reliance Assistant',
    'chat.open_aria': 'Open Reliance Assistant',
    'chat.title': 'Reliance Assistant',
    'chat.subtitle': 'Here to help · no medical advice',
    'chat.panel_aria': 'Reliance Assistant FAQ',
    'chat.close_aria': 'Close assistant',
    'chat.q_booking': 'How to book',
    'chat.q_documents': 'Documents',
    'chat.q_status': 'Check status',
    'chat.q_medical': 'Medical question',
    'chat.q_booking_text': 'How do I book an appointment?',
    'chat.q_documents_text': 'What documents do I need?',
    'chat.q_status_text': 'Where is my appointment status?',
    'chat.q_medical_text': 'I have a medical question',
    'chat.input_label': 'Ask a non-medical FAQ question',
    'chat.placeholder': 'Ask about booking, documents, shifts, or hours…',
    'chat.send': 'Send',
    'chat.send_aria': 'Send question',
    'chat.typing': 'Typing…',
    'chat.topic_services': 'Our services',
    'chat.topic_book': 'How to book',
    'chat.topic_docs': 'Documents needed',
    'chat.topic_hours': 'Hours & location',
    'chat.topic_shifts': 'Available shifts',
    'chat.clear_aria': 'Start a new chat',
    'chat.act_register_book': 'Register to book',
    'chat.act_login_book': 'Login to Book',
    'chat.act_register_login': 'Register or log in',
    'chat.act_reset': 'Reset password',
    'chat.act_call': '📞 Call the Center',
    'chat.ans_medical': "I hear your concern, and I want to make sure you get the safest care. Because I'm a clinic guide and not a doctor, I can't give medical advice, diagnoses, or prescriptions.\n\n🩺 Please talk directly with your nephrologist or call our care team using the button below.",
    'chat.ans_scope': "I'm your **Reliance Assistant**! Here is what I can help you with:\n• **Appointment booking** — step-by-step guidance\n• **Required documents** — just your Nephrologist’s Endorsement & Valid ID\n• **Clinic hours, shifts & directions** — Monday to Saturday\n• **Account help & general FAQs** — password resets and dialysis basics\n\nJust tap a topic below or type any question!",
    'chat.ans_why': "Your **Nephrologist’s Endorsement** lets our care team follow your doctor's exact treatment plan safely, and your **Valid ID** confirms your identity before your session.",
    'chat.ans_missing': "Don't worry — you can still reach out to us! Both your **Nephrologist’s Endorsement** and a **Valid ID** are needed before a booking can be confirmed.\n\nIf you're missing either one right now, please call our staff so we can guide you on what to do next.",
    'chat.ans_login': "You can check your live appointment status, past sessions, and uploaded files anytime in your **Patient Panel**.\n\nJust log in or create an account using the button below.",
    'chat.ans_docs': "Good news — you only need **two documents** to book:\n• **Nephrologist’s Endorsement** (from your kidney doctor)\n• **Valid ID** (any government-issued ID)\n\nUpload them as **PDF, JPEG, PNG, or WebP** (up to 5 MB each). Nothing else is required!",
    'chat.ans_cost': "Treatment fees and coverage depend on your **PhilHealth eligibility**, and some medicines or lab tests may be billed separately.\n\nOur staff will gladly walk you through exact rates before your first session — feel free to give us a call.",
    'chat.ans_next': "Your nephrologist decides how often you need dialysis, and each visit is booked by request.\n\nLog in to your **Patient Panel**, open **Book Appointment**, choose your preferred date and shift, and our staff will confirm your slot.",
    'chat.ans_booking': "Booking takes just **5 simple steps**:\n1. Create your account (or sign in with Google)\n2. Complete your personal and medical profile\n3. Pick your preferred date and shift\n4. Upload your **Nephrologist’s Endorsement** and **Valid ID**\n5. Wait for our staff to verify and confirm your slot",
    'chat.ans_shifts': "We're open **Monday to Saturday** with three shifts:\n• **Morning:** 8:00 AM – 11:00 AM\n• **Midday:** 11:00 AM – 2:00 PM\n• **Afternoon:** 2:00 PM – 5:00 PM\n\nWe are closed on Sundays, and shift slots are confirmed by our staff.",
    'chat.ans_reschedule': "Need to update a booking? Open **Book Appointment → My appointments** in your Patient Panel:\n• **Pending or Under Review:** choose **Change date** right away.\n• **Confirmed appointments:** tap **Request reschedule** or **Request cancellation** for staff review.",
    'chat.ans_password': "No problem! Click **Forgot password** on the Log In page, and we'll send a secure reset link straight to your email.",
    'chat.ans_hours': "We're open **Monday–Saturday, 8:00 AM – 5:00 PM** (closed Sundays).\n\n📍 Mabini Community Hospital, Sitio Mailayin, Brgy. Pulong Niogan, Mabini, Batangas\n📞 0969 161 3662\n✉️ redci.mabini@thebestrenalcare.com",
    'chat.ans_hdonly': "Not only for CKD — while **Chronic Kidney Disease** is the most common reason for long-term dialysis, hemodialysis also supports Acute Kidney Injury (AKI) and urgent kidney care.\n\nHere at Reliance, we focus on steady, ongoing support for CKD patients.",
    'chat.ans_dialysis': "**Hemodialysis** is a gentle, machine-assisted treatment that filters waste and extra fluid from your blood when your kidneys need help doing that job.\n\nMost patients come in a few times each week.",
    'chat.ans_ckd': "**Chronic Kidney Disease (CKD)** means the kidneys gradually lose their ability to filter blood well. Stage 5 is the stage where regular dialysis helps keep your body balanced and feeling better.",
    'chat.ans_duration': "A typical hemodialysis session lasts about **3 to 4 hours**, usually **3 times a week** — though your nephrologist will tailor the exact schedule for you.",
    'chat.ans_nephro': "Yes, hemodialysis is usually an ongoing part of your care, and your **nephrologist** stays closely involved to monitor your progress and adjust your plan.\n\nFeel free to call our staff if you have questions about doctor schedules.",
    'chat.ans_diet': "Many dialysis patients are advised to watch their intake of **salt (sodium), potassium, phosphorus, and fluids** (such as bananas, potatoes, and salty or processed foods).\n\nYour nephrologist can give you a meal plan tailored just for you.",
    'chat.ans_side': "It's fairly common to feel **tired, dizzy, or slightly itchy** after a session as your body adjusts to fluid changes.\n\nAlways let your nurse or doctor know right away if you feel unwell so they can take care of you.",
    'chat.ans_prep': "Here are a few simple tips to feel comfortable during your visit:\n1. **Clothing:** wear loose, short-sleeved clothes for easy arm access.\n2. **Food & drink:** follow your doctor’s instructions before coming in.\n3. **Comfort:** bring a light blanket, sweater, or headphones.\n4. **ID:** remember to bring a **Valid ID**.",
    'chat.ans_safety': "Your comfort and safety always come first. Our team follows strict hygiene and infection-control standards.\n\nPlease call our center anytime if you'd like more details about our facility and staff.",
    'chat.ans_hello': "Hello! Welcome to **Reliance Dialysis Center Web**. 👋\n\nHow can I help you today? Feel free to pick a topic below or type your question.",
    'chat.ans_thanks': "You're very welcome! Let me know anytime if you have more questions about booking, documents, or visiting our clinic.",
    'chat.ans_bye': "Thank you for visiting **Reliance Dialysis Center Web**. Take care and have a wonderful day!",
    'chat.ans_fallback': "I want to make sure you get the right answer! Try picking a topic below, or reach our friendly staff directly:\n\n📞 **0969 161 3662**\n✉️ redci.mabini@thebestrenalcare.com",
    'chat.ans_ai_unavailable': "I'm having a little trouble answering custom questions right now. You can tap a helpful topic below, or call our care team directly at **0969 161 3662** — we're happy to help!",
    'chat.ans_greeting': "Hello! Welcome to **Reliance Dialysis Center Web**. 👋\n\nI'm here to help with booking steps, required documents, clinic hours, and account questions. For medical advice, please reach out to your doctor or our care team.\n\nHow can I help you today?",
    'auth.welcome': "Welcome back",
    'auth.welcome_sub': "Log in to book appointments and view your records.",
    'auth.email': "Email",
    'auth.password': "Password",
    'auth.password_ph': "Enter your password",
    'auth.password_hint': "At least 8 characters",
    'auth.show': "Show",
    'auth.hide': "Hide",
    'auth.show_aria': "Show password",
    'auth.hide_aria': "Hide password",
    'auth.forgot': "Forgot password?",
    'auth.login_btn': "Log in",
    'auth.logging_in': "Logging in…",
    'auth.no_account': "No account yet?",
    'auth.create_one': "Create one",
    'auth.create_title': "Create your account",
    'auth.step1': "Step 1: Personal information",
    'auth.step2': "Step 2: Account",
    'auth.step2_hint': "Email and password for signing in",
    'auth.confirm_password': "Confirm password",
    'auth.back': "Back",
    'auth.continue': "Continue",
    'auth.create_account': "Create account",
    'auth.already': "Already registered?",
    'auth.log_in_link': "Log in",
    'auth.passwords_note': "Passwords are encrypted and stored securely. Application records never expose passwords.",
    'auth.send_reset': "Send Reset Link",
    'auth.back_login': "Back to Log In",
    'auth.new_password': "New password",
    'auth.confirm_new': "Confirm new password",
    'auth.update_password': "Update Password",
    'auth.or': "or",
    'auth.google_login': "Log in with Google",
    'auth.google_register': "Create account with Google",
    'chat.affirm_action': 'Great. Use the button below to continue.',
    'chat.affirm_none': 'Okay! What else can I help you with?'
  },
  tl: {
    'nav.home': 'Home',
    'nav.about': 'Tungkol',
    'nav.services': 'Mga Serbisyo',
    'nav.login': 'Login',
    'nav.login_create': 'Login / Gumawa ng account',
    'hero.book_now': 'Mag-book ng appointment ngayon',
    'hero.learn_more': 'Alamin pa',
    'footer.hours_note': 'Napapailalim sa huling kumpirmasyon ng center ang oras ng operasyon at kapasidad.',
    'lang.label': 'Wika',
    'lang.en': 'EN',
    'lang.tl': 'TL',
    'chat.toggle': 'Reliance Assistant',
    'chat.open_aria': 'Buksan ang Reliance Assistant',
    'chat.title': 'Reliance Assistant',
    'chat.subtitle': 'Handang tumulong · walang medical advice',
    'chat.panel_aria': 'Reliance Assistant FAQ',
    'chat.close_aria': 'Isara ang assistant',
    'chat.q_booking': 'Paano mag-book',
    'chat.q_documents': 'Mga dokumento',
    'chat.q_status': 'I-check ang status',
    'chat.q_medical': 'Tanong medikal',
    'chat.q_booking_text': 'Paano po mag-book ng appointment?',
    'chat.q_documents_text': 'Anong mga dokumento po ang kailangan ko?',
    'chat.q_status_text': 'Nasaan na po ang status ng appointment ko?',
    'chat.q_medical_text': 'May tanong po ako tungkol sa kalusugan',
    'chat.input_label': 'Magtanong ng non-medical na FAQ',
    'chat.placeholder': 'Magtanong sa booking, dokumento, shift, o oras…',
    'chat.send': 'Ipadala',
    'chat.send_aria': 'Ipadala ang tanong',
    'chat.typing': 'Nagta-type…',
    'chat.topic_services': 'Aming mga serbisyo',
    'chat.topic_book': 'Paano mag-book',
    'chat.topic_docs': 'Mga dokumentong kailangan',
    'chat.topic_hours': 'Oras at lokasyon',
    'chat.topic_shifts': 'Mga available na shift',
    'chat.clear_aria': 'Magsimula ng bagong chat',
    'chat.act_register_book': 'Mag-register para mag-book',
    'chat.act_login_book': 'Mag-log in para mag-book',
    'chat.act_register_login': 'Mag-register o mag-log in',
    'chat.act_reset': 'I-reset ang password',
    'chat.act_call': '📞 Tawagan ang center',
    'chat.ans_medical': "Naiintindihan ko po ang inyong alalahanin, at nais naming masiguro ang ligtas ninyong pag-aalaga. Bilang gabay sa clinic, hindi po ako makapagbibigay ng medikal na payo, diagnosis, o reseta.\n\n🩺 Makipag-ugnayan po nang direkta sa inyong nephrologist o tawagan ang aming care team gamit ang button sa ibaba.",
    'chat.ans_scope': "Ako po ang inyong **Reliance Assistant**! Matutulungan ko po kayo sa:\n• **Pag-book ng appointment** — hakbang-hakbang na gabay\n• **Mga dokumentong kailangan** — Nephrologist’s Endorsement at Valid ID lang\n• **Oras ng clinic, mga shift at lokasyon** — Lunes hanggang Sabado\n• **Tulong sa account at mga FAQ** — password reset at kaalaman sa dialysis\n\nPumili lang po ng paksa sa ibaba o i-type ang inyong tanong!",
    'chat.ans_why': "Ang **Nephrologist’s Endorsement** ay tumutulong sa aming team na masunod nang ligtas ang plano ng inyong doktor, habang ang **Valid ID** naman ay para makumpirma ang inyong pagkakakilanlan.",
    'chat.ans_missing': "Huwag po kayong mag-alala — pwede po kayong tumawag sa amin! Pareho pong kailangan ang **Nephrologist’s Endorsement** at **Valid ID** bago makumpirma ang booking.\n\nKung kulang pa po ang isa ngayon, tawagan lang ang aming staff para matulungan at magabayan kayo.",
    'chat.ans_login': "Makikita po ninyo ang status ng appointment, mga nakaraang session, at mga nai-upload na dokumento sa inyong **Patient Panel**.\n\nMag-log in o gumawa ng account gamit ang button sa ibaba.",
    'chat.ans_docs': "Magandang balita — **dalawang dokumento** lang po ang kailangan para makapag-book:\n• **Nephrologist’s Endorsement** (mula sa inyong kidney doctor)\n• **Valid ID** (anumang government-issued ID)\n\nMaaaring i-upload ito bilang **PDF, JPEG, PNG, o WebP** (hanggang 5 MB bawat isa). Wala na pong ibang kailangan!",
    'chat.ans_cost': "Nakadepende po ang bayarin at coverage sa inyong **PhilHealth eligibility**, at maaaring hiwalay na singilin ang ilang gamot o lab test.\n\nMalugod pong ipapaliwanag ng aming staff ang eksaktong detalye bago ang unang session — tawagan lang po kami.",
    'chat.ans_next': "Ang inyong nephrologist po ang nagtatakda kung gaano kadalas ang session ninyo.\n\nMag-log in lang sa **Patient Panel**, buksan ang **Book Appointment**, pumili ng petsa at shift, at kukumpirmahin ng staff ang inyong slot.",
    'chat.ans_booking': "Madali lang po mag-book sa **5 simpleng hakbang**:\n1. Gumawa ng account (o mag-sign in gamit ang Google)\n2. Kumpletuhin ang personal at medical profile\n3. Pumili ng gustong petsa at shift\n4. I-upload ang **Nephrologist’s Endorsement** at **Valid ID**\n5. Hintayin ang review at kumpirmasyon ng aming staff",
    'chat.ans_shifts': "Bukas po kami **Lunes hanggang Sabado** na may tatlong shift:\n• **Morning:** 8:00 AM – 11:00 AM\n• **Midday:** 11:00 AM – 2:00 PM\n• **Afternoon:** 2:00 PM – 5:00 PM\n\nSarado po kami tuwing Linggo, at kukumpirmahin ng staff ang inyong slot.",
    'chat.ans_reschedule': "Kailangan pong magpalit o magkansela? Buksan ang **Book Appointment → My appointments** sa Patient Panel:\n• **Pending o Under Review:** pwedeng pumili agad ng **Change date**.\n• **Kumpirmadong booking:** pindutin ang **Request reschedule** o **Request cancellation** para ma-review ng staff.",
    'chat.ans_password': "Walang problema po! Pindutin lang ang **Forgot password** sa Log In page, at magpapadala kami ng secure reset link sa inyong email.",
    'chat.ans_hours': "Bukas po kami **Lunes–Sabado, 8:00 AM – 5:00 PM** (sarado tuwing Linggo).\n\n📍 Mabini Community Hospital, Sitio Mailayin, Brgy. Pulong Niogan, Mabini, Batangas\n📞 0969 161 3662\n✉️ redci.mabini@thebestrenalcare.com",
    'chat.ans_hdonly': "Hindi lang po para sa CKD. Bagama't ito ang pinakakaraniwang dahilan, ginagamit din ang hemodialysis sa Acute Kidney Injury (AKI) at ilang agarang kaso.\n\nSa Reliance, nakatuon po kami sa tuloy-tuloy at maasikasong suporta para sa mga pasyenteng may CKD.",
    'chat.ans_dialysis': "Ang **hemodialysis** ay gamutang gumagamit ng makina para salain ang dumi at sobrang tubig sa dugo kapag nahihirapan na ang kidneys.\n\nKaraniwang ginagawa ito nang ilang beses bawat linggo.",
    'chat.ans_ckd': "Ang **Chronic Kidney Disease (CKD)** ay unti-unting paghina ng kakayahan ng kidneys na maglinis ng dugo. Sa Stage 5, nakakatulong ang regular na dialysis para mapanatiling maayos ang kondisyon ng katawan.",
    'chat.ans_duration': "Karaniwang tumatagal ng **3 hanggang 4 na oras** ang bawat session, kadalasan ay **3 beses sa isang linggo** depende sa plano ng inyong nephrologist.",
    'chat.ans_nephro': "Opo, karaniwang tuloy-tuloy ang hemodialysis at patuloy na babantayan ng inyong **nephrologist** ang inyong kalagayan.\n\nKung may tanong sa schedule ng doktor, tawag lang po sa aming staff.",
    'chat.ans_diet': "Karaniwang pinapayuhan ang mga pasyente na bantayan ang **alat (sodium), potassium, phosphorus, at pag-inom ng tubig** (gaya ng saging, patatas, at processed food).\n\nMas mainam pong kumonsulta sa inyong nephrologist para sa akmang meal plan.",
    'chat.ans_side': "Karaniwan pong makaramdam ng **pagod, bahagyang pagkahilo, o pangangati** pagkatapos ng session habang nag-aadjust ang katawan.\n\nSabihin po agad sa inyong nurse o doktor kung hindi maganda ang pakiramdam para maasikaso kayo agad.",
    'chat.ans_prep': "Narito ang ilang simpleng paalala para maging komportable ang inyong session:\n1. **Damit:** magsuot ng maluwag at komportableng damit na may maikling manggas.\n2. **Pagkain at inumin:** sundin ang bilin ng inyong doktor.\n3. **Ginhawa:** magdala ng manipis na kumot, jacket, o headphones.\n4. **ID:** huwag kalimutang magdala ng **Valid ID**.",
    'chat.ans_safety': "Prayoridad po namin ang inyong kaligtasan at ginhawa. Mahigpit na sumusunod ang aming team sa kalinisan at infection-control standards.\n\nTawagan lang po kami kung may nais pa kayong itanong.",
    'chat.ans_hello': "Kumusta po! Maligayang pagdating sa **Reliance Dialysis Center Web**. 👋\n\nPaano ko po kayo matutulungan ngayon? Pumili lang ng paksa sa ibaba o i-type ang inyong tanong.",
    'chat.ans_thanks': "Walang anuman po! Magtanong lang po ulit anytime kung may iba pang katanungan tungkol sa booking, dokumento, o aming clinic.",
    'chat.ans_bye': "Salamat po sa pakikipag-ugnayan sa **Reliance Dialysis Center Web**. Ingat po at magandang araw!",
    'chat.ans_fallback': "Gusto ko pong masiguro na makukuha ninyo ang tamang sagot! Pumili lang ng paksa sa ibaba, o tawagan nang direkta ang aming staff:\n\n📞 **0969 161 3662**\n✉️ redci.mabini@thebestrenalcare.com",
    'chat.ans_ai_unavailable': "Medyo nahihirapan po akong sumagot sa ibang custom na tanong ngayon. Pwede po kayong pumili ng paksa sa ibaba o tumawag sa aming care team sa **0969 161 3662** — handa po kaming tumulong!",
    'chat.ans_greeting': "Kumusta po! Maligayang pagdating sa **Reliance Dialysis Center Web**. 👋\n\nMatutulungan ko po kayo sa pag-book, mga kailangang dokumento, oras ng clinic, at mga tanong sa account. Para sa medikal na payo, makipag-ugnayan po sa inyong doktor o sa aming clinic staff.\n\nPaano ko po kayo matutulungan ngayon?",
    'auth.welcome': "Maligayang pagbabalik",
    'auth.welcome_sub': "Mag-log in para mag-book ng appointment at tingnan ang inyong records.",
    'auth.email': "Email",
    'auth.password': "Password",
    'auth.password_ph': "Ilagay ang inyong password",
    'auth.password_hint': "Hindi bababa sa 8 characters",
    'auth.show': "Ipakita",
    'auth.hide': "Itago",
    'auth.show_aria': "Ipakita ang password",
    'auth.hide_aria': "Itago ang password",
    'auth.forgot': "Nakalimutan ang password?",
    'auth.login_btn': "Mag-log in",
    'auth.logging_in': "Nagla-log in…",
    'auth.no_account': "Wala pa po kayong account?",
    'auth.create_one': "Gumawa ng account",
    'auth.create_title': "Gumawa ng inyong account",
    'auth.step1': "Hakbang 1: Personal na impormasyon",
    'auth.step2': "Hakbang 2: Account",
    'auth.step2_hint': "Email at password para sa pag-log in",
    'auth.confirm_password': "Kumpirmahin ang password",
    'auth.back': "Bumalik",
    'auth.continue': "Magpatuloy",
    'auth.create_account': "Gumawa ng account",
    'auth.already': "Nakarehistro na po kayo?",
    'auth.log_in_link': "Mag-log in",
    'auth.passwords_note': "Ligtas at naka-encrypt na iniimbak ang mga password. Hindi ito kailanman inilalantad sa mga record.",
    'auth.send_reset': "Ipadala ang Reset Link",
    'auth.back_login': "Bumalik sa Log In",
    'auth.new_password': "Bagong password",
    'auth.confirm_new': "Kumpirmahin ang bagong password",
    'auth.update_password': "I-update ang Password",
    'auth.or': "o",
    'auth.google_login': "Mag-log in gamit ang Google",
    'auth.google_register': "Gumawa ng account gamit ang Google",
    'chat.affirm_action': 'Sige po. Gamitin ang button sa ibaba para magpatuloy.',
    'chat.affirm_none': 'Sige po! Ano pa po ang maitutulong ko?'
  }
};

export function getLang() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'tl' ? 'tl' : 'en';
  } catch {
    return 'en';
  }
}

export function setLang(lang) {
  const next = lang === 'tl' ? 'tl' : 'en';
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage unavailable: language applies to this page only */ }
  document.documentElement.lang = next === 'tl' ? 'fil' : 'en';
  return next;
}

export function t(key, lang = getLang()) {
  return STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
}

// Fills every [data-i18n] element with its text, and every [data-i18n-attr="attribute:key"] attribute (supports ";" for multiple).
export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  root.querySelectorAll('[data-i18n-attr]').forEach((node) => {
    node.dataset.i18nAttr.split(';').forEach((pair) => {
      const [attribute, key] = pair.trim().split(':');
      if (attribute && key) node.setAttribute(attribute, t(key));
    });
  });
  document.documentElement.lang = getLang() === 'tl' ? 'fil' : 'en';
}

// Renders the EN | TL switch into container and wires it. Changing language updates the page without a reload.
export function mountLanguageSwitch(container) {
  if (!container) return;
  const current = getLang();
  container.className = `lang-switch ${container.className || ''}`.trim();
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', t('lang.label'));
  container.innerHTML = `<button type="button" data-lang="en" aria-pressed="${current === 'en'}">${t('lang.en')}</button><button type="button" data-lang="tl" aria-pressed="${current === 'tl'}">${t('lang.tl')}</button>`;
  container.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => {
      const lang = setLang(button.dataset.lang);
      container.querySelectorAll('[data-lang]').forEach((other) => other.setAttribute('aria-pressed', String(other.dataset.lang === lang)));
      applyTranslations(document);
      window.dispatchEvent(new CustomEvent('reliance:langchange', { detail: { lang } }));
    });
  });
}
