-- Fase IVA/estimativa inicial (2026-12-23) — enquadramento de IVA do
-- profissional, snapshot fiscal da estimativa inicial (link pessoal Pro) e
-- campos do orçamento final (calculadora mão-de-obra/materiais, verba 2.27).
--
-- NÃO EXECUTAR sem autorização explícita — este ficheiro é só para revisão e
-- teste local (supabase start). Mesma convenção dos restantes
-- migration_*.sql deste repositório.

-- ── professionals: enquadramento de IVA (conta inteira, não por especialidade) ──
-- NULL = por confirmar (contas antigas, nunca configuraram isto). Nunca
-- assumir 'tributavel' nem isenção por omissão — decisão de negócio
-- explícita: "não assumas que já incluem IVA nem acrescentes imposto
-- automaticamente".
alter table professionals add column if not exists vat_regime text
  check (vat_regime in ('isento_art53', 'tributavel'));

-- Só tem significado quando vat_regime = 'tributavel'. NULL = por confirmar.
-- true = os preços que o profissional configura em /config já incluem IVA;
-- false = o IVA acresce ao preço configurado.
alter table professionals add column if not exists vat_prices_include_tax boolean;

comment on column professionals.vat_regime is
  'Enquadramento de IVA do profissional para os seus próprios serviços (nunca confundir com o IVA da subscrição FaçoPorTi). NULL = por confirmar.';
comment on column professionals.vat_prices_include_tax is
  'Só relevante quando vat_regime = tributavel: os preços configurados já incluem IVA (true) ou acresce (false). NULL = por confirmar.';

-- ── leads: snapshot write-once da estimativa inicial mostrada ao cliente ──
-- Gerado uma única vez (rota dedicada /api/leads/initial-estimate, só para
-- leads do link pessoal de um profissional Pro), nunca recalculado depois —
-- alterações posteriores a preços ou ao enquadramento de IVA não podem
-- mudar o que o cliente já viu. NULL até a estimativa ser gerada (ou quando
-- não se aplica: marketplace, plano não-Pro, sem fórmula/preço disponível).
alter table leads add column if not exists initial_estimate jsonb;

comment on column leads.initial_estimate is
  'Snapshot write-once da estimativa inicial (valor/intervalo + nota de IVA) mostrada ao cliente no ecrã de confirmação do link pessoal Pro. Nunca reescrito depois de criado.';

-- ── quotes: snapshot do enquadramento de IVA no momento do cálculo ──
-- Mesma regra do value_source/accepted_at (migration_p0_quotes_value_source.sql):
-- só escrito na PRIMEIRA geração da quote (ver app/api/quote/generate e
-- app/api/quote/estimate) — recálculos posteriores omitem estes campos do
-- upsert para nunca os sobrescrever.
alter table quotes add column if not exists vat_regime_snapshot text;
alter table quotes add column if not exists vat_prices_include_tax_snapshot boolean;

comment on column quotes.vat_regime_snapshot is
  'Cópia de professionals.vat_regime no momento em que esta quote foi calculada pela primeira vez. Nunca atualizado por alterações posteriores.';
comment on column quotes.vat_prices_include_tax_snapshot is
  'Cópia de professionals.vat_prices_include_tax no momento em que esta quote foi calculada pela primeira vez. Nunca atualizado por alterações posteriores.';

-- ── quotes: calculadora de IVA do orçamento final (app/leads/[id]) ──
-- Preenchidos só quando o profissional confirma o enquadramento fiscal
-- daquele orçamento em concreto (nunca inferidos automaticamente). Isento
-- art. 53º não usa estes campos (a isenção é da conta toda, ver
-- professionals.vat_regime) — só relevante para profissionais tributáveis.
alter table quotes add column if not exists valor_mao_obra numeric;
alter table quotes add column if not exists valor_materiais numeric;
-- 'taxa_unica' (materiais <=20%, uma taxa para tudo) ou 'discriminado'
-- (materiais >20%, mão-de-obra e materiais com taxas diferentes).
alter table quotes add column if not exists vat_final_mode text
  check (vat_final_mode in ('taxa_unica', 'discriminado'));
alter table quotes add column if not exists vat_rate_unica numeric
  check (vat_rate_unica in (6, 23));
alter table quotes add column if not exists vat_rate_mao_obra numeric
  check (vat_rate_mao_obra in (6, 23));
-- Acima de 20% de materiais (discriminado), cada material fica sujeito à
-- taxa que lhe corresponder — NUNCA fixada a 23% pela aplicação (Informação
-- Vinculativa n.º 21328 da AT: "deve aplicar-se a taxa reduzida aos
-- serviços prestados e às transmissões de bens (materiais) efetuadas, a
-- taxa que lhes corresponda"). Corrigido 2026-12-23 — a versão anterior
-- deste comentário dizia (incorretamente) que ia sempre a 23%.
alter table quotes add column if not exists vat_rate_materiais numeric
  check (vat_rate_materiais in (6, 23));
-- Confirmação explícita do profissional de que a obra cumpre as condições da
-- verba 2.27 (tipo de imóvel/obra) — a percentagem de materiais sozinha
-- nunca decide elegibilidade, só o limiar de 20% dentro de uma obra já
-- elegível. Sem isto a true, a aplicação nunca oferece 6%.
alter table quotes add column if not exists verba_227_confirmed boolean not null default false;
alter table quotes add column if not exists vat_confirmed_at timestamptz;

comment on column quotes.valor_mao_obra is 'Mão de obra, antes de IVA — indicado pelo profissional na calculadora do orçamento final.';
comment on column quotes.valor_materiais is 'Materiais incorporados fornecidos pelo profissional, antes de IVA — indicado na calculadora do orçamento final.';
comment on column quotes.vat_final_mode is 'taxa_unica (materiais <=20% do total antes de IVA) ou discriminado (>20%, mão-de-obra e materiais com taxas diferentes).';
comment on column quotes.verba_227_confirmed is 'O profissional confirmou que esta obra cumpre as condições da verba 2.27 da Lista I do CIVA (necessário para qualquer taxa de 6%).';
comment on column quotes.vat_confirmed_at is 'Data em que o profissional confirmou o enquadramento de IVA deste orçamento final. NULL = ainda por confirmar.';
