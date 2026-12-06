-- Patient barangay (dropdown). Municipality and barangay now replace the free-text home address.
-- The stored address is still written, built as "Barangay, Municipality, Batangas"
-- (or "Outside Batangas"), so existing screens and reports keep working.
-- Existing patients keep their old address text and barangay stays empty until they
-- save their personal profile; the profile is then incomplete until they pick one.

ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS barangay text;

COMMENT ON COLUMN public.patients.barangay IS 'Barangay chosen from the municipality list (empty for Outside Batangas and for patients not yet updated).';
