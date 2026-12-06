-- Reliance Dialysis Center Inc.: remove stored civil status data.
-- Applied to MINI CAPSTONE as drop_patient_civil_status. Permanent: the values are not recoverable.

ALTER TABLE public.patients DROP COLUMN IF EXISTS civil_status;
