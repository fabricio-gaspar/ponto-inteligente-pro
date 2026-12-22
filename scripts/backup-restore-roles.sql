-- Execute em sessão autorizada para gerar apenas os nomes e atributos necessários
-- à restauração isolada. O resultado não contém senhas e não deve ser versionado.
SELECT format(
  'CREATE ROLE %I NOLOGIN %s;',
  rolname,
  CASE WHEN rolsuper THEN 'SUPERUSER' ELSE 'NOSUPERUSER' END
)
FROM pg_roles
WHERE rolname <> 'postgres' AND rolname !~ '^pg_'
ORDER BY rolname;
