import Link from 'next/link'
import type { Metadata } from 'next'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Política de Privacidade | FaçoPorTi',
  description: 'Como o FaçoPorTi recolhe, usa e protege os dados pessoais de clientes e profissionais na plataforma.',
}

export default function PrivacidadePage() {
  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      <Canonical path="/privacidade" />
      <div style={{ background: '#0d0f1e', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between">
          <Link href="/" className="text-xl font-semibold text-white">
            Faço<span style={{ color: '#c9a84c' }}>PorTi</span>
          </Link>
          <Link href="/" className="text-sm text-gray-500 hover:text-white transition-colors">← Início</Link>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-12">
        <h1 className="text-3xl font-black text-white mb-2">Política de Privacidade</h1>
        <p className="text-gray-500 text-sm mb-10">Última atualização: 4 de setembro de 2026</p>

        <div className="space-y-8 text-gray-300 leading-relaxed">

          <section>
            <h2 className="text-lg font-bold text-white mb-3">1. Quem somos</h2>
            <p className="mb-2">O FaçoPorTi é uma plataforma de gestão de leads e orçamentos para profissionais independentes em Portugal.</p>
            <p className="mb-1"><strong className="text-white">Responsável pelo tratamento:</strong> Gilson Gomes de Oliveira</p>
            <p className="mb-1"><strong className="text-white">NIF:</strong> 232 619 808</p>
            <p className="mb-1"><strong className="text-white">Morada:</strong> Av. Embaixador Assis Chateaubriand, n.º 21, 2.º Direito, 2780-197 Oeiras, Lisboa, Portugal</p>
            <p className="mt-2">Contacto geral: <a href="mailto:contacto@façoporti.com" className="text-indigo-400 hover:underline">contacto@façoporti.com</a></p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">2. Que dados recolhemos</h2>
            <p className="mb-3"><strong className="text-white">Profissionais:</strong> nome, endereço de email, número de telefone, especialidade, zona de atuação e informações de pagamento (processadas pela Stripe — não armazenamos dados de cartão).</p>
            <p><strong className="text-white">Clientes que pedem orçamentos:</strong> nome, número de telefone, email (opcional), descrição do trabalho pretendido e ficheiros multimédia (fotos/vídeos) enviados voluntariamente.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">3. Para que usamos os dados</h2>
            <ul className="space-y-2 list-disc list-inside">
              <li>Conectar clientes a profissionais qualificados</li>
              <li>Gerar orçamentos automáticos</li>
              <li>Enviar notificações por email sobre novos pedidos</li>
              <li>Processar pagamentos de subscrições e créditos</li>
              <li>Melhorar a plataforma</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">4. Base legal (RGPD)</h2>
            <p>O tratamento dos dados baseia-se na execução de um contrato (art. 6.º, n.º 1, al. b) do RGPD) para os utilizadores registados, e no consentimento (al. a)) para os clientes que submetem pedidos de orçamento. O consentimento é recolhido de forma explícita no momento da submissão do pedido e pode ser retirado a qualquer momento mediante contacto.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">5. Com quem partilhamos os dados</h2>
            <ul className="space-y-2 list-disc list-inside">
              <li><strong className="text-white">Profissional destinatário:</strong> ao submeter um pedido, o cliente aceita que os seus dados de contacto sejam partilhados com o profissional destinatário, que é determinado da seguinte forma: (a) se o pedido for feito através do link pessoal de um profissional, os dados vão exclusivamente para esse profissional; (b) se o pedido for feito através do marketplace, os dados vão para o profissional que desbloquear o lead com um crédito. Em nenhum caso os dados são partilhados com múltiplos profissionais simultaneamente.</li>
              <li><strong className="text-white">Stripe (EUA):</strong> processamento de pagamentos. A Stripe opera sob as Cláusulas Contratuais-Tipo (CCT/SCC) aprovadas pela Comissão Europeia, garantindo proteção adequada dos dados transferidos para fora da UE.</li>
              <li><strong className="text-white">Twilio (EUA):</strong> envio e receção de mensagens via WhatsApp — notificações automáticas de novos pedidos ao profissional (incluindo nome, telefone e serviço pretendido do cliente) e respostas automáticas a quem contacta a plataforma por WhatsApp. A Twilio opera sob as Cláusulas Contratuais-Tipo (CCT/SCC) aprovadas pela Comissão Europeia, garantindo proteção adequada dos dados transferidos para fora da UE.</li>
              <li><strong className="text-white">Supabase:</strong> armazenamento de dados em servidores na União Europeia (Irlanda).</li>
              <li><strong className="text-white">Resend / Amazon SES (Irlanda):</strong> envio de emails transacionais, processado na UE.</li>
            </ul>
            <p className="mt-3">Não vendemos dados a terceiros.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">6. Durante quanto tempo guardamos os dados</h2>
            <ul className="space-y-2 list-disc list-inside">
              <li><strong className="text-white">Contas de profissionais:</strong> conservados enquanto a conta estiver ativa. Após eliminação, apagados no prazo de 30 dias, salvo obrigações legais (ex: faturas — 10 anos).</li>
              <li><strong className="text-white">Dados de clientes (pedidos de orçamento):</strong> conservados por um máximo de 2 anos após a data do pedido, salvo se o cliente solicitar apagamento antes.</li>
              <li><strong className="text-white">Ficheiros multimédia:</strong> apagados no prazo de 30 dias após encerramento do lead.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">7. Os seus direitos</h2>
            <p className="mb-3">Ao abrigo do RGPD, tem direito a:</p>
            <ul className="space-y-2 list-disc list-inside">
              <li>Aceder aos seus dados pessoais</li>
              <li>Retificar dados incorretos</li>
              <li>Solicitar o apagamento dos dados ("direito a ser esquecido")</li>
              <li>Opor-se ao tratamento ou solicitar a limitação</li>
              <li>Portabilidade dos dados</li>
              <li>Retirar o consentimento a qualquer momento, sem prejuízo da licitude do tratamento efetuado antes da retirada</li>
              <li>Apresentar reclamação à CNPD (Comissão Nacional de Proteção de Dados — <a href="https://www.cnpd.pt" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline">cnpd.pt</a>)</li>
            </ul>
            <p className="mt-3">Para exercer os seus direitos, contacte-nos em <a href="mailto:contacto@façoporti.com" className="text-indigo-400 hover:underline">contacto@façoporti.com</a>.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">8. Cookies</h2>
            <p>Utilizamos apenas cookies estritamente necessários para autenticação e funcionamento da plataforma. Não utilizamos cookies de rastreamento ou publicidade. Consulte a nossa <Link href="/cookies" className="text-indigo-400 hover:underline">Política de Cookies</Link> para mais detalhes.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">9. Estatísticas de utilização</h2>
            <p className="mb-3">Recolhemos estatísticas técnicas de utilização da plataforma — por exemplo, visitas às páginas, cliques nos botões de contacto (WhatsApp, email) e início/conclusão de pedidos de orçamento. Esta recolha não usa cookies de analítica nem de publicidade.</p>
            <p className="mb-3">Para calcular um número aproximado de visitantes únicos por dia, o endereço IP e o tipo de navegador (User-Agent) são processados temporariamente, em memória, no momento do pedido, para gerar um identificador técnico através de uma função criptográfica unidirecional (HMAC-SHA256) com uma chave secreta permanente do servidor. Como a data entra no cálculo, o identificador resultante é diferente todos os dias, mesmo sendo a mesma chave secreta a gerá-lo. <strong className="text-white">O IP e o User-Agent não são guardados nas tabelas de analítica</strong> — apenas o identificador diário resultante, que não permite reconstruir o IP original nem seguir a mesma pessoa entre dias diferentes.</p>
            <p className="mb-3">O FaçoPorTi não guarda deliberadamente o IP ou o User-Agent nas tabelas de analítica nem nos logs criados pela aplicação. Não podemos garantir o mesmo sobre os registos técnicos gerados automaticamente pela infraestrutura de alojamento (Vercel), que podem conter estes dados por curtos períodos, fora do nosso controlo direto, para fins de operação e segurança da própria infraestrutura.</p>
            <p className="mb-3">Este processo é uma pseudonimização, não uma anonimização absoluta — os dados continuam sujeitos às garantias do RGPD como qualquer outro tratamento de dados pessoais. A ausência de cookies não elimina, por si só, as obrigações do RGPD aplicáveis a este tratamento.</p>
            <p className="mb-1"><strong className="text-white">Finalidade:</strong> medir o desempenho da plataforma e apoiar os profissionais a entender a origem e conversão dos seus pedidos.</p>
            <p className="mb-1"><strong className="text-white">Base legal:</strong> interesse legítimo (art. 6.º, n.º 1, al. f) do RGPD). Esta base foi adotada após uma avaliação de interesse legítimo que pondera a finalidade (melhoria do serviço e do desempenho comercial dos profissionais), a necessidade (não existe forma menos intrusiva de medir visitas e conversão sem processar, ainda que temporariamente, IP e User-Agent) e o impacto nos direitos dos visitantes (mínimo: sem identificação direta, sem cookies persistentes, sem partilha com terceiros, sem publicidade, retenção limitada).</p>
            <p><strong className="text-white">Prazo de retenção:</strong> os registos individuais de eventos são conservados por 90 dias; findo esse prazo, ficam resumidos em estatísticas agregadas por dia (sem qualquer identificador de visitante) e conservadas por até 24 meses.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">10. Segurança</h2>
            <p>Os dados são transmitidos por HTTPS e armazenados em servidores seguros na União Europeia. As passwords são armazenadas de forma encriptada (bcrypt) e nunca em texto simples.</p>
          </section>

          <section>
            <h2 className="text-lg font-bold text-white mb-3">11. Alterações a esta política</h2>
            <p>Em caso de alterações relevantes, notificaremos os utilizadores por email com 30 dias de antecedência.</p>
          </section>

        </div>
      </div>

      <footer className="border-t mt-16" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
        <div className="max-w-3xl mx-auto px-6 py-6 flex items-center justify-between">
          <p className="text-sm text-gray-600">© 2026 FaçoPorTi</p>
          <div className="flex gap-6">
            <Link href="/privacidade" className="text-sm text-gray-600 hover:text-white transition-colors">Privacidade</Link>
            <Link href="/cookies" className="text-sm text-gray-600 hover:text-white transition-colors">Cookies</Link>
            <Link href="/termos" className="text-sm text-gray-600 hover:text-white transition-colors">Termos</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
