// Local patient-area guidance. No patient records or chat text are sent to a service.
export function patientChatAnswer(input, language = 'en') {
  const q = String(input || '').toLowerCase().trim();
  const tl = language === 'tl';
  const action = (section, en, filipino) => ({ section, label: tl ? filipino : en });
  if (/(emergency|severe|chest pain|trouble breathing|symptom|pain|diagnos|medicat|medicin|dosage|prescrib|gamot|reseta|sakit|hirap huminga)/.test(q)) return {
    text: tl ? 'Hindi po ako nagbibigay ng medikal na payo o diagnosis. Makipag-ugnayan po sa inyong doktor o care team. Kung emergency o malubha ang sintomas, tumawag sa emergency services o pumunta sa pinakamalapit na emergency department.' : 'I cannot diagnose or give medical advice. Please contact your doctor or care team. For an emergency or severe symptoms, contact emergency services or go to the nearest emergency department.',
    action: { label: tl ? 'Tawagan ang clinic' : 'Call the clinic', href: 'tel:+639691613662' }
  };
  if (/(resched|cancel|change date|kansela|palit.*petsa|baguhin.*petsa)/.test(q)) return {
    text: tl ? 'Sa **Book Appointment**, hanapin ang **My appointments** at piliin ang appointment. Ang nakabinbing request ay maaaring baguhin ang petsa; ang kumpirmadong appointment ay maaaring mag-request ng reschedule. Para sa cancellation, sundin ang mga prompt at tingnan ang status pagkatapos.' : 'Open **Book Appointment** and find **My appointments**. Pending requests may offer Change date; confirmed appointments may offer Request reschedule for staff review. To cancel, follow the prompts and check the resulting status.',
    action: action('book-appointment', 'Open appointments', 'Buksan ang appointments')
  };
  if (!/(document|dokumento|upload|file)/.test(q) && /(status|track|my appointment|appointment history|my booking|kumpirmado|katayuan|aking appointment)/.test(q)) return {
    text: tl ? 'Buksan ang **Book Appointment → My appointments** para makita ang kasalukuyang status at history. Ang Pending ay hindi pa kumpirmado; tanging staff ang makapagkumpirma ng petsa at machine. Hindi ko po nakikita ang inyong personal na status.' : 'Open **Book Appointment → My appointments** to see your status and history. Pending is not confirmed; staff confirm the date and machine. I cannot see your personal appointment status.',
    action: action('book-appointment', 'Open appointments', 'Buksan ang appointments')
  };
  if (/(document|dokumento|upload|endorsement|valid id|file|requirements?)/.test(q)) return {
    text: tl ? 'Sa **My Records**, makikita ninyo ang mga dokumento at ang status ng mga ito. Karaniwang kailangan ang endorsement ng nephrologist at valid ID. Kung may katanggap-tanggap na dating dokumento, maaari itong gamitin muli; sundin ang ipinapakita sa booking at makipag-ugnayan sa clinic kung may problema.' : 'Open **My Records** to see your documents and their status. A nephrologist’s endorsement and valid ID are generally required. Acceptable previously submitted documents may be reused; follow the booking instructions or contact the clinic if there is a problem.',
    action: action('my-records', 'Open My Records', 'Buksan ang My Records')
  };
  if (/(session|history|my record|records|result|treatment record|talaan)/.test(q)) return {
    text: tl ? 'Sa **My Records**, makikita ang profile, dokumento at mga appointment request ninyo. Hindi ko po nakikita o naipapaliwanag ang inyong personal na resulta; makipag-usap sa care team para dito.' : 'Open **My Records** for your profile, documents and appointment requests. I cannot see or interpret your personal results; ask your care team about them.',
    action: action('my-records', 'Open My Records', 'Buksan ang My Records')
  };
  if (/(profile|account details|contact details|personal information|impormasyon|account)/.test(q)) return {
    text: tl ? 'Piliin ang inyong pangalan sa itaas at buksan ang **My Profile** para makita o baguhin ang impormasyon. Maaari ring buksan ang **My Records** para sa inyong profile. Kung kailangang kumpletuhin muna ito, sundin ang mga prompt sa screen.' : 'Select your name at the top and open **My Profile** to view or update your information. You can also find your profile in **My Records**. If your profile must be completed first, follow the prompts on screen.',
    action: action('my-records', 'Open My Records', 'Buksan ang My Records')
  };
  if (/(book|appointment|schedule|shift|petsa|magpa.?schedule|iskedyul)/.test(q)) return {
    text: tl ? 'Sa **Book Appointment**, piliin ang available na petsa at shift at sundin ang mga hakbang. I-submit ang request at hintayin ang kumpirmasyon ng staff; ang pagpili ng petsa ay hindi pa kumpirmadong appointment.' : 'In **Book Appointment**, choose an available date and shift and follow the steps. Submit the request and wait for staff confirmation; choosing a date does not itself confirm an appointment.',
    action: action('book-appointment', 'Open Book Appointment', 'Buksan ang Book Appointment')
  };
  return null;
}
