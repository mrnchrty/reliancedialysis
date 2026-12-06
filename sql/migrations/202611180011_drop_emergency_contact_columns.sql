-- Reliance Dialysis Center Inc.: remove stored emergency contact data (name, relationship, number).
-- Applied to MINI CAPSTONE as drop_emergency_contact_columns. Permanent: the values are not recoverable.

ALTER TABLE public.patients
  DROP COLUMN IF EXISTS emergency_contact_name,
  DROP COLUMN IF EXISTS emergency_contact_relationship,
  DROP COLUMN IF EXISTS emergency_contact_number;
