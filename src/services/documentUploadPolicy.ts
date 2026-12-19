export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
export const DOCUMENT_MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
};

export function documentUploadExtension(file: Pick<File, 'type' | 'size'>): string {
  if (file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) throw new Error('O arquivo deve ter até 20 MB e não pode estar vazio.');
  const extension = DOCUMENT_MIME_EXTENSIONS[file.type.toLowerCase()];
  if (!extension) throw new Error('Formato de arquivo não permitido.');
  return extension;
}
