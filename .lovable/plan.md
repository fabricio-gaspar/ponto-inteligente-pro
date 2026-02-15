

# Recuperacao de Senha - Fluxo Completo

## Problema Atual

O botao "Esqueci minha senha" envia o email, mas quando o usuario clica no link recebido, nada acontece porque:

1. Nao existe uma pagina para digitar a nova senha
2. O `redirectTo` aponta para `window.location.origin` sem considerar o HashRouter (`#`)
3. O evento `PASSWORD_RECOVERY` do sistema de autenticacao nao e detectado

## O Que Sera Feito

### 1. Criar pagina de redefinicao de senha (`src/pages/ResetPassword.tsx`)
- Formulario com "Nova senha" e "Confirmar senha"
- Validacao de tamanho minimo (6 caracteres) e confirmacao
- Mesmo estilo visual da tela de login (fundo escuro + card branco centralizado)
- Apos redefinir com sucesso, redireciona para o Dashboard

### 2. Adicionar rota no `src/App.tsx`
- Nova rota publica: `/auth/reset-password` (sem protecao, pois o usuario ainda esta no fluxo de recuperacao)

### 3. Detectar evento de recuperacao no `src/contexts/AuthContext.tsx`
- Quando o sistema de autenticacao emitir o evento `PASSWORD_RECOVERY`, redirecionar automaticamente o usuario para a pagina de redefinicao de senha

### 4. Corrigir o link de redirecionamento no `src/pages/Auth.tsx`
- Alterar o `redirectTo` de `window.location.origin` para `window.location.origin + '/#/auth/reset-password'`
- Isso garante que o link do email leve o usuario direto para o formulario de nova senha

## Arquivos Modificados
- `src/pages/ResetPassword.tsx` -- novo arquivo
- `src/App.tsx` -- adicionar rota
- `src/contexts/AuthContext.tsx` -- detectar evento PASSWORD_RECOVERY
- `src/pages/Auth.tsx` -- corrigir redirectTo

