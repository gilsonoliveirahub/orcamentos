# Estado — Funil de emails pós-registo (2026-12-30)

- Funil construído e a funcionar (`lib/professional-onboarding-funnel.ts`, `/api/followup`). `ONBOARDING_FUNNEL_ENABLED` **desligada** em produção.
- Incidente de 30/12 fechado: correção entregue aos 5 profissionais afetados (Luiz Santos, Marcos Santos, DrySolutions Pladur, Lucas Nascimento, Leandro Lima Ferreira). Fix aplicado e testado: janela de 10 dias desde o registo (`FUNNEL_WINDOW_DAYS`) + verificação do `trial_ends_at` real para os passos de dia 5/7. `/api/followup?dryRun=true` passa a ser obrigatório antes de qualquer disparo manual ou de ligar a flag.
- Página `/admin/emails` construída, publicada e verificada (resumo hoje/total, contadores por passo, secção "Em falta ou com erro", lista cronológica com filtros).

## Pendente (já combinado com o Gilson)

Email 1 (dia 2) dos 4 profissionais em trial — amanhã, 31/12:
1. Correr `?dryRun=true`.
2. Mostrar a lista exata ao Gilson — tem de incluir o Bruno Magalhães.
3. Disparar manualmente só com o OK dele.
4. Se correr limpo, religar `ONBOARDING_FUNNEL_ENABLED` para os Emails 2 (03/01) e 3 (05/01) seguirem pelo motor automático.

**Regra permanente: nenhum envio real sem o OK final do Gilson.**
