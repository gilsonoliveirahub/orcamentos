-- Envios avulsos do admin (/admin/emails/enviar, 2026-12-30) — mesmo rasto de
-- auditoria do funil (professional_email_log), passo próprio 'manual'.
-- 'subject' guarda o assunto exato enviado (nenhum outro step precisa disto:
-- welcome/day2/day5/day7 têm assunto fixo no código; 'correction' também
-- tinha assunto fixo — só os envios avulsos variam de vez para vez).
alter table professional_email_log add column if not exists subject text;

alter table professional_email_log drop constraint if exists professional_email_log_step_check;
alter table professional_email_log add constraint professional_email_log_step_check
  check (step in ('welcome', 'day2', 'day5', 'day7', 'correction', 'manual'));

-- O índice único "1 sent por profissional+step" (migration original do
-- funil) faz sentido para welcome/day2/day5/day7 (idempotência da
-- sequência automática), mas bloquearia um admin a enviar um segundo email
-- avulso diferente à mesma pessoa — 'manual' é sempre repetível de
-- propósito. Restringe o índice aos 4 passos do funil.
drop index if exists professional_email_log_sent_once_idx;
create unique index professional_email_log_sent_once_idx
  on professional_email_log (professional_id, step)
  where status = 'sent' and step in ('welcome', 'day2', 'day5', 'day7');
