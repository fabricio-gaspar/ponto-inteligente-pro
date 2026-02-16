ALTER TABLE employees ADD COLUMN IF NOT EXISTS portal_nivel text NOT NULL DEFAULT 'leitura';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS portal_senha text;