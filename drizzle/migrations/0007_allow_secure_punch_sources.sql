ALTER TABLE public.punches DROP CONSTRAINT punches_source_check;
ALTER TABLE public.punches ADD CONSTRAINT punches_source_check
CHECK (source = ANY (ARRAY['KIOSK','WEB','MOBILE','OFFLINE_SYNC','API','kiosk','web','offline']));