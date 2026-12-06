-- Reliance Dialysis Center Inc. — relationship to emergency contact (required by the patient portal check)
ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS emergency_contact_relationship text;
