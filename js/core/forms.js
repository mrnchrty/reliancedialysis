// Profile field definitions, "Other" handling and DB-backed profile saves.
import { $, $$, esc, selectField, inputField, textareaField, formData, SELECT_PLACEHOLDER, manilaTodayISO } from './dom.js';
import { getSupabase, mutate } from './supabase.js';
import { BARANGAYS } from './barangays.js';

export const WEEKDAY_NAMES = {
  1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday'
};

export const MUNICIPALITIES = [
  'Agoncillo', 'Alitagtag', 'Balayan', 'Balete', 'Batangas City', 'Bauan', 'Calaca', 'Calatagan', 'Cuenca', 'Ibaan',
  'Laurel', 'Lemery', 'Lian', 'Lipa City', 'Lobo', 'Mabini', 'Malvar', 'Mataasnakahoy', 'Nasugbu', 'Padre Garcia',
  'Rosario', 'San Jose', 'San Juan', 'San Luis', 'San Nicolas', 'San Pascual', 'Santa Teresita', 'Santo Tomas',
  'Taal', 'Talisay', 'Tanauan City', 'Taysan', 'Tingloy', 'Tuy', 'Outside Batangas'
];

export const MATCHED_MUNICIPALITY_SOURCE = 'Matched from address - staff to confirm';
export const OUTSIDE_BATANGAS = 'Outside Batangas';
export const SEX_OPTIONS = ['Female', 'Male'];

export const PERSONAL_LABELS = {
  full_name: 'Full name', sex: 'Gender', date_of_birth: 'Birthdate',
  contact_number: 'Contact number', municipality: 'Municipality', barangay: 'Barangay'
};

// The stored address is built from the municipality and barangay dropdowns, so older
// screens and reports that read the address keep working.
export function composeAddress({ barangay = '', municipality = '' } = {}) {
  if (!municipality) return '';
  if (municipality === OUTSIDE_BATANGAS) return OUTSIDE_BATANGAS;
  return barangay ? `${barangay}, ${municipality}, Batangas` : '';
}

// Medical information required before booking. Other medical fields are no longer collected on the form.
export const MEDICAL_LABELS = {
  height: 'Height', weight: 'Weight', blood_type: 'Blood type', diagnosis: 'Kidney condition'
};

// Kidney condition options (stored as the label text in patient_medical_profiles.diagnosis).
// A saved value that is not in this list is still shown and kept, so older entries are not lost.
export const KIDNEY_CONDITION_OPTIONS = [
  'Chronic kidney disease, stage 1',
  'Chronic kidney disease, stage 2',
  'Chronic kidney disease, stage 3',
  'Chronic kidney disease, stage 4',
  'Chronic kidney disease, stage 5 (end-stage kidney disease)',
  'Acute kidney injury',
  'Others'
];

// Blood type options. "I don't know" is stored as 'Unknown' so patients are not blocked.
export const BLOOD_TYPE_OPTIONS = [
  { value: 'A+', label: 'A+' }, { value: 'A-', label: 'A-' }, { value: 'B+', label: 'B+' }, { value: 'B-', label: 'B-' },
  { value: 'AB+', label: 'AB+' }, { value: 'AB-', label: 'AB-' }, { value: 'O+', label: 'O+' }, { value: 'O-', label: 'O-' },
  { value: 'Unknown', label: "I don't know" }
];

export function configTimeSlots(config) {
  return Array.isArray(config?.time_slots) ? config.time_slots : [];
}

export function configOperatingDays(config) {
  const days = Array.isArray(config?.operating_days) ? config.operating_days.map(Number) : [1, 2, 3, 4, 5, 6];
  return days.filter((d) => d >= 1 && d <= 6); // Sunday remains closed.
}

export function requiredDocumentTypes(config) {
  return Array.isArray(config?.required_document_types) ? config.required_document_types : [];
}

export function prettyDocumentType(value) {
  return String(value || '').replace("'s", '’s');
}

export function slotDisplay(config, slotId) {
  const slot = configTimeSlots(config).find((s) => s.id === slotId);
  return slot?.display || slot?.label || slotId || '—';
}

function otherTextField({ name, label, value = '', hint = '' }) {
  return `<div class="form-field other-field" data-other-wrapper="${esc(name)}" hidden>
    <label for="field-${esc(name)}">${esc(label)} <span class="required" title="Required">*</span></label>
    <input id="field-${esc(name)}" name="${esc(name)}" type="text" value="${esc(value)}" placeholder="Please specify" />
    ${hint ? `<small class="field-hint">${esc(hint)}</small>` : ''}
    <small class="field-error" aria-live="polite"></small>
  </div>`;
}

export function bindOtherFields(root) {
  const triggers = $$('[data-other-trigger]', root);
  for (const trigger of triggers) {
    const target = trigger.dataset.otherTrigger;
    const expected = trigger.dataset.otherValue || 'Other';
    const wrapper = $(`[data-other-wrapper="${CSS.escape(target)}"]`, root);
    const field = wrapper?.querySelector('input, textarea, select');
    const sync = () => {
      const visible = trigger.value === expected;
      if (wrapper) wrapper.hidden = !visible;
      if (field) {
        field.required = visible;
        if (!visible) field.classList.remove('invalid');
      }
    };
    trigger.addEventListener('change', sync);
    sync();
  }
  bindAgeField(root);
  bindBarangayField(root);
}

// Whole years between a birthdate (YYYY-MM-DD) and today in Manila. Returns '' when unknown or in the future.
export function ageFromBirthdate(iso, today = manilaTodayISO()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!match) return '';
  const [birthYear, birthMonth, birthDay] = match.slice(1).map(Number);
  const [nowYear, nowMonth, nowDay] = String(today).split('-').map(Number);
  if (!nowYear) return '';
  let years = nowYear - birthYear;
  if (nowMonth < birthMonth || (nowMonth === birthMonth && nowDay < birthDay)) years -= 1;
  return years < 0 ? '' : String(years);
}

// The personal details shared by sign-up and the profile form, in the order: name, gender, age, birthdate,
// contact number, home address. Age is calculated from the birthdate and is never saved on its own.
function personalDetailFields(patient = {}) {
  const sex = patient.sex || '';
  return `${inputField({ name: 'full_name', label: 'Full name', value: patient.full_name || '', required: true, placeholder: 'As written on your identification', autocomplete: 'name', className: 'span-2' })}
    <div class="form-field">
      <label for="field-sex">Gender <span class="required" title="Required">*</span></label>
      <select id="field-sex" name="sex" required>
        <option value="" disabled${!sex ? ' selected' : ''}>${SELECT_PLACEHOLDER}</option>
        ${SEX_OPTIONS.map((v) => `<option value="${esc(v)}"${sex === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}
      </select><small class="field-error" aria-live="polite"></small>
    </div>
    ${inputField({ name: 'date_of_birth', label: 'Birthdate', type: 'date', value: patient.date_of_birth || '', required: true, max: manilaTodayISO() })}
    <div class="form-field">
      <label for="field-age">Age</label>
      <input id="field-age" name="age" type="text" value="${esc(ageFromBirthdate(patient.date_of_birth))}" readonly />
      <small class="field-hint">Calculated from your birthdate.</small>
    </div>
    ${inputField({ name: 'contact_number', label: 'Contact number', value: patient.contact_number || '', required: true, placeholder: 'Phone or mobile number', autocomplete: 'tel', className: 'span-2' })}
    <fieldset class="span-2 address-group" style="border:0;padding:0;margin:0;min-width:0">
      <legend style="font-weight:500;color:var(--ink);font-size:.84rem;margin-bottom:.38rem;padding:0">Address <span class="required" title="Required">*</span></legend>
      <div class="form-grid" style="margin:0">
        ${selectField({ name: 'municipality', label: 'Municipality', options: MUNICIPALITIES, value: patient.municipality || '', required: true,
          hint: patient.municipality_source === MATCHED_MUNICIPALITY_SOURCE ? 'Matched from your address. Please confirm it is correct.' : 'Municipality of residence in Batangas, or Outside Batangas.' })}
        ${barangayField(patient)}
      </div>
    </fieldset>`;
}

// Barangay dropdown. Its options follow the municipality chosen above it (see bindBarangayField).
// Hidden for Outside Batangas, which has no barangay list.
function barangayField(patient = {}) {
  const municipality = patient.municipality || '';
  const list = BARANGAYS[municipality] || [];
  const hidden = municipality === OUTSIDE_BATANGAS || !municipality;
  const options = list.map((b) => `<option value="${esc(b)}"${patient.barangay === b ? ' selected' : ''}>${esc(b)}</option>`).join('');
  return `<div class="form-field" data-barangay-field${hidden ? ' hidden' : ''}>
    <label for="field-barangay">Barangay <span class="required" title="Required">*</span></label>
    <select id="field-barangay" name="barangay" ${hidden ? '' : 'required'}>
      <option value="" disabled${!patient.barangay ? ' selected' : ''}>${esc(municipality ? SELECT_PLACEHOLDER : 'Choose a municipality first')}</option>${options}
    </select>
    <small class="field-hint">Barangay of residence.</small>
    <small class="field-error" aria-live="polite"></small>
  </div>`;
}

// Keeps the Barangay list in step with the municipality, and hides it for Outside Batangas.
export function bindBarangayField(root) {
  const municipality = root.querySelector('[name="municipality"]');
  const wrapper = root.querySelector('[data-barangay-field]');
  const select = wrapper?.querySelector('select[name="barangay"]');
  if (!municipality || !wrapper || !select) return;
  const sync = (keep = '') => {
    const name = municipality.value;
    const hidden = !name || name === OUTSIDE_BATANGAS;
    const list = BARANGAYS[name] || [];
    select.innerHTML = `<option value="" disabled${!keep ? ' selected' : ''}>${esc(name ? SELECT_PLACEHOLDER : 'Choose a municipality first')}</option>`
      + list.map((b) => `<option value="${esc(b)}"${keep === b ? ' selected' : ''}>${esc(b)}</option>`).join('');
    select.value = list.includes(keep) ? keep : '';
    select.required = !hidden;
    select.disabled = !name;
    wrapper.hidden = hidden;
    if (hidden) select.classList.remove('invalid');
  };
  municipality.addEventListener('change', () => sync(''));
  sync(select.value);
}

// Sign-up step 1: personal details only.
export function personalSignupFields(patient = {}) {
  return `<div class="form-grid">${personalDetailFields(patient)}</div>`;
}

export function personalProfileFields(patient = {}, { includeEmail = true } = {}) {
  return `<div class="form-grid">
    ${includeEmail ? inputField({ name: 'email', label: 'Account email', value: patient.email || '', required: false, attrs: 'readonly', hint: 'Account email is linked to your login credentials.' }) : ''}
    ${personalDetailFields(patient)}
  </div>`;
}

// Keeps the Age box in step with the birthdate.
export function bindAgeField(root) {
  const dob = root.querySelector('[name="date_of_birth"]');
  const age = root.querySelector('[name="age"]');
  if (!dob || !age) return;
  const update = () => { age.value = ageFromBirthdate(dob.value); };
  dob.addEventListener('input', update);
  dob.addEventListener('change', update);
}

export function medicalProfileFields(profile = {}, config = {}) {
  const blood = profile.blood_type || '';
  // A saved value that is not in the list was typed as "Others: ..." earlier; show it as Others with the text filled in.
  const savedKidney = profile.diagnosis || '';
  const kidneyIsOther = savedKidney && !KIDNEY_CONDITION_OPTIONS.includes(savedKidney);
  const kidney = kidneyIsOther ? 'Others' : savedKidney;
  const kidneyOtherText = kidneyIsOther ? savedKidney : '';
  return `<div class="form-grid">
    ${inputField({ name: 'height', label: 'Height (cm)', type: 'number', min: '1', max: '300', step: '0.01', value: profile.height ?? '', required: true, placeholder: 'e.g. 160' })}
    ${inputField({ name: 'weight', label: 'Weight (kg)', type: 'number', min: '1', max: '500', step: '0.01', value: profile.weight ?? '', required: true, placeholder: 'e.g. 55' })}
    <div class="form-field">
      <label for="field-blood_type">Blood type <span class="required" title="Required">*</span></label>
      <select id="field-blood_type" name="blood_type" required>
        <option value="" disabled hidden${!blood ? ' selected' : ''}></option>
        ${BLOOD_TYPE_OPTIONS.map((o) => `<option value="${esc(o.value)}"${blood === o.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}
      </select><small class="field-error" aria-live="polite"></small>
    </div>
    <div class="form-field span-2">
      <label for="field-diagnosis">Kidney condition <span class="required" title="Required">*</span></label>
      <select id="field-diagnosis" name="diagnosis" required data-other-trigger="diagnosis_other" data-other-value="Others">
        <option value="" disabled hidden${!kidney ? ' selected' : ''}></option>
        ${KIDNEY_CONDITION_OPTIONS.map((v) => `<option value="${esc(v)}"${kidney === v ? ' selected' : ''}>${esc(v)}</option>`).join('')}
      </select><small class="field-error" aria-live="polite"></small>
    </div>
    <div class="span-2">${otherTextField({ name: 'diagnosis_other', label: 'Specify kidney condition', value: kidneyOtherText })}</div>
  </div>`;
}

export function missingPersonalFields(patient = {}) {
  const missing = [];
  for (const [key, label] of Object.entries(PERSONAL_LABELS)) {
    if (key === 'barangay' && patient.municipality === OUTSIDE_BATANGAS) continue;
    if (!String(patient[key] ?? '').trim()) missing.push(label);
  }
  if (patient.sex && !SEX_OPTIONS.includes(patient.sex)) missing.push('Gender (Female or Male)');
  return missing;
}

export function missingMedicalFields(profile = {}) {
  const missing = [];
  for (const [key, label] of Object.entries(MEDICAL_LABELS)) {
    const value = profile[key];
    if (value === null || value === undefined || String(value).trim() === '') missing.push(label);
  }
  return missing;
}

export function readPersonalForm(form) {
  const data = formData(form);
  const municipality = String(data.municipality || '').trim() || null;
  const barangay = municipality === OUTSIDE_BATANGAS ? null : (String(data.barangay || '').trim() || null);
  const values = {
    full_name: String(data.full_name || '').trim(),
    date_of_birth: data.date_of_birth || null,
    sex: String(data.sex || '').trim(),
    sex_other: null,
    barangay,
    address: composeAddress({ barangay: barangay || '', municipality: municipality || '' }),
    municipality,
    contact_number: String(data.contact_number || '').trim()
  };
  return values;
}

// Kidney condition: a dropdown choice, or the text typed under "Others".
function kidneyValue(data) {
  const choice = String(data.diagnosis || '').trim();
  if (choice === 'Others') return String(data.diagnosis_other || '').trim() || null;
  return choice || null;
}

export function readMedicalForm(form) {
  const data = formData(form);
  return {
    height: data.height === '' || data.height === undefined ? null : Number(data.height),
    weight: data.weight === '' || data.weight === undefined ? null : Number(data.weight),
    blood_type: String(data.blood_type || '').trim() || null,
    diagnosis: kidneyValue(data)
  };
}

export async function savePersonalProfile(context, values) {
  const client = await getSupabase();
  const complete = missingPersonalFields(values).length === 0;
  const payload = { ...values, profile_completed_at: complete ? new Date().toISOString() : null };
  await mutate(client.from('patients').update(payload).eq('patient_id', context.patientId));
  return complete;
}

export async function saveMedicalProfile(context, values) {
  const client = await getSupabase();
  const complete = missingMedicalFields(values).length === 0;
  const payload = {
    patient_id: context.patientId,
    ...values,
    profile_updated_by: context.user.id,
    profile_completed_at: complete ? new Date().toISOString() : null
  };
  await mutate(client.from('patient_medical_profiles').upsert(payload, { onConflict: 'patient_id' }));
  return complete;
}

export function renderProfileCompletion(patient, medical, config) {
  const personalMissing = missingPersonalFields(patient || {});
  const medicalMissing = missingMedicalFields(medical || {});
  const all = [...personalMissing.map((x) => `Personal: ${x}`), ...medicalMissing.map((x) => `Medical: ${x}`)];
  const complete = all.length === 0;
  return {
    complete,
    personalMissing,
    medicalMissing,
    html: `<div class="profile-status ${complete ? 'is-complete' : 'is-incomplete'}">
      <strong>${complete ? 'Profile complete' : 'Information still needed'}</strong>
      <p>${complete ? 'Saved personal and medical information can be reused for succeeding appointment requests.' : 'Complete the following before submitting an appointment request:'}</p>
      ${complete ? '' : `<ul>${all.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`}
    </div>`
  };
}
