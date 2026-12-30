-- Incidente 2026-12-30: 5 profissionais antigos (Luiz Santos, Marcos Santos,
-- DrySolutions Pladur, Lucas Nascimento, Leandro Lima Ferreira) receberam por
-- engano o Email 3 do funil ("Hoje é o último dia do teu trial") com uma data
-- há muito ultrapassada (ver lib/professional-onboarding-funnel.ts, guarda
-- FUNNEL_WINDOW_DAYS/closeToTrialEnd aplicada depois disto). O Gilson
-- aprovou um email de correção único para estes 5, fora do motor do funil
-- (não é nenhum dos Emails 0-3) — mas continua a precisar de ficar registado
-- no mesmo rasto de auditoria, daí este novo valor em vez de uma tabela à
-- parte.
alter table professional_email_log drop constraint if exists professional_email_log_step_check;
alter table professional_email_log add constraint professional_email_log_step_check
  check (step in ('welcome', 'day2', 'day5', 'day7', 'correction'));
