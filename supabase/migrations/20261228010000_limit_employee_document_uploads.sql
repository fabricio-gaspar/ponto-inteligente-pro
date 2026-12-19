-- Apply storage-side limits to new uploads. Existing objects are unchanged.
UPDATE storage.buckets
SET file_size_limit = 20971520,
    allowed_mime_types = ARRAY[
      'application/pdf','image/jpeg','image/png','image/webp','text/plain','text/csv',
      'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet'
    ]::text[]
WHERE id = 'employee-documents';
