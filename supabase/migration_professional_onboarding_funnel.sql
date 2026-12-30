-- Funil de emails pós-registo do profissional (2026-12-30).
--
-- Contexto: diagnóstico aos registos de 28-29/12/2026 (Bruno Magalhães,
-- Julien, Adams Eduardo, Ivo Inácio) encontrou emails de boas-vindas e
-- notificações de admin a nunca saírem, sem nenhum rasto em lado nenhum —
-- causa: app/api/auth/register/route.ts disparava os emails sem `await` e
-- sem `after()`, o que deixa o Vercel livre para congelar a função antes do
-- pedido HTTP ao Resend terminar. Corrigido nesse ficheiro; esta tabela
-- existe para que isto nunca mais fique invisível, sejam quais forem as
-- outras causas possíveis de falha no futuro.
--
-- 'step' usa os mesmos nomes do brief (welcome = Email 0, day2/day5/day7 =
-- Emails 1/2/3) — nunca números soltos, para a condição de idempotência
-- (unique em professional_id+step) ser legível só pelo nome da coluna.
create table if not exists professional_email_log (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals(id) on delete cascade,
  step            text not null check (step in ('welcome', 'day2', 'day5', 'day7')),
  status          text not null check (status in ('sent', 'failed', 'skipped')),
  reason          text,
  resend_id       text,
  created_at      timestamptz not null default now()
);

-- Garante a idempotência a nível de base de dados (não só na lógica
-- aplicacional): nunca pode existir mais do que uma linha com status='sent'
-- para o mesmo par profissional+passo. Permite repetir 'failed'/'skipped'
-- (uma tentativa falhada não pode bloquear a próxima).
create unique index if not exists professional_email_log_sent_once_idx
  on professional_email_log (professional_id, step)
  where status = 'sent';

create index if not exists professional_email_log_professional_id_idx
  on professional_email_log(professional_id);

alter table professional_email_log enable row level security;
-- Só leitura via service_role (mesmo padrão de notification_log/admin_audit_log)

-- Marca quando o profissional gravou preços pela última vez a partir do
-- próprio dashboard (app/config, handleSave) — usado pelo funil para saber
-- se o passo "configurar preços" já está feito. Nunca inferido a partir dos
-- valores de omissão (price_m2_walls=4/5/6, min_quote=150): alguém que
-- concorda com esses valores e nunca mexe ficaria sempre "por configurar".
alter table professionals add column if not exists prices_updated_at timestamptz;
