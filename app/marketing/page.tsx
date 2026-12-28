'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { track } from '@/lib/track-client'
import { HOMEPAGE_FAQ } from '@/lib/homepage-faq'
import { CREDIT_PACKS, formatEur } from '@/lib/marketplace-credits'

export default function MarketingPage() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  // P5 (2026-09-19): seletor Mensal/Anual da secção de preços — só
  // informativo nesta página pública (troca os valores mostrados); a
  // escolha real acontece em /upgrade, depois do login.
  const [pricingCycle, setPricingCycle] = useState<'monthly' | 'annual'>('monthly')

  useEffect(() => {
    track({ event_type: 'page_view', path: '/' })
  }, [])

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white font-sans">

      {/* NAV — faixa branca (ao contrário do resto da página, que fica
          inalterado): logótipo real da marca antes do nome, links em azul
          escuro, "Pedir orçamento" com contorno azul, "Criar conta" dourado
          (já era, mantido). Nunca mexe na secção escura abaixo. */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-black/10 shadow-sm">
        <div className="flex items-center justify-between px-5 md:px-8 py-4 md:py-5">
          <span className="flex items-center gap-2.5">
            <img src="/icon-512.png" alt="FaçoPorTi"
              className="w-9 h-9 md:w-10 md:h-10 rounded-xl object-contain flex-shrink-0"
              style={{ border: '1px solid rgba(15,23,42,0.1)' }} />
            <span className="text-xl font-semibold tracking-tight text-[#0f172a]">
              Faço<span className="text-[#c9a84c]">PorTi</span>
            </span>
          </span>
          {/* Desktop nav */}
          <div className="hidden md:flex items-center gap-6">
            <a href="#como-funciona" className="text-sm text-[#1e3a8a] hover:text-[#1d4ed8] transition-colors">Como funciona</a>
            <a href="#precos" className="text-sm text-[#1e3a8a] hover:text-[#1d4ed8] transition-colors">Preços</a>
            <Link href="/login" className="text-sm text-[#1e3a8a] hover:text-[#1d4ed8] transition-colors">Entrar</Link>
            <Link href="/pedir" className="text-sm text-[#1e3a8a] border border-[#1e3a8a]/40 px-4 py-2 rounded-full hover:border-[#1e3a8a] hover:bg-[#1e3a8a]/5 transition-colors">
              Pedir orçamento
            </Link>
            <Link href="/login?tab=register&role=professional" className="text-sm bg-[#c9a84c] text-black font-medium px-4 py-2 rounded-full hover:bg-[#e0bf6a] transition-colors">
              Criar conta
            </Link>
          </div>
          {/* Mobile nav toggle */}
          <div className="flex md:hidden items-center gap-3">
            <Link href="/login?tab=register&role=professional" className="text-sm bg-[#c9a84c] text-black font-medium px-4 py-2 rounded-full">
              Criar conta
            </Link>
            <button onClick={() => setMobileNavOpen(o => !o)}
              className="flex flex-col gap-1.5 p-1"
              aria-label="Menu">
              <span className={`block h-0.5 w-6 bg-[#1e3a8a] transition-all ${mobileNavOpen ? 'rotate-45 translate-y-2' : ''}`} />
              <span className={`block h-0.5 w-6 bg-[#1e3a8a] transition-all ${mobileNavOpen ? 'opacity-0' : ''}`} />
              <span className={`block h-0.5 w-6 bg-[#1e3a8a] transition-all ${mobileNavOpen ? '-rotate-45 -translate-y-2' : ''}`} />
            </button>
          </div>
        </div>
        {/* Mobile menu */}
        {mobileNavOpen && (
          <div className="md:hidden flex flex-col px-5 pb-5 gap-3 border-t border-black/10 bg-white">
            <a href="#como-funciona" onClick={() => setMobileNavOpen(false)}
              className="text-sm text-[#1e3a8a] py-3 border-b border-black/10">Como funciona</a>
            <a href="#precos" onClick={() => setMobileNavOpen(false)}
              className="text-sm text-[#1e3a8a] py-3 border-b border-black/10">Preços</a>
            <Link href="/pedir" className="text-sm text-[#1e3a8a] py-3 border-b border-black/10">Pedir orçamento</Link>
            <Link href="/login" className="text-sm text-[#1e3a8a] py-3">Entrar</Link>
          </div>
        )}
      </nav>

      {/* HERO */}
      <section className="relative min-h-screen flex items-center justify-center overflow-hidden">
        {/* Background image */}
        <div className="absolute inset-0">
          <img
            src="/images/home-hero/hero-painter.jpg"
            alt="Pintor profissional"
            className="w-full h-full object-cover opacity-20"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0a0a0a]/60 via-[#0a0a0a]/40 to-[#0a0a0a]" />
        </div>

        <div className="relative z-10 text-center max-w-4xl mx-auto px-6 pt-24">
          <div className="inline-flex items-center gap-2 bg-white/5 border border-white/10 rounded-full px-4 py-2 text-sm text-white/70 mb-8">
            <span className="w-2 h-2 rounded-full bg-[#c9a84c] animate-pulse" />
            Para todos os profissionais independentes em Portugal
          </div>

          <h1 className="text-5xl md:text-7xl font-bold leading-tight tracking-tight mb-6">
            Recebe clientes diretamente<br />
            <span className="text-[#c9a84c]">no teu WhatsApp.</span>
          </h1>

          <p className="text-lg md:text-xl text-white/60 max-w-2xl mx-auto mb-3 leading-relaxed">
            Cria o teu link profissional, partilha nas redes e recebe pedidos já com orçamento estimado.
          </p>
          <p className="text-base text-white/40 max-w-xl mx-auto mb-10 leading-relaxed">
            Também podes aceder a pedidos da plataforma na tua zona.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/login?tab=register&role=professional" className="w-full sm:w-auto text-center bg-[#c9a84c] text-black font-semibold px-8 py-4 rounded-full text-lg hover:bg-[#e0bf6a] transition-colors">
              Começar a receber clientes
            </Link>
            <a href="#como-funciona" className="w-full sm:w-auto text-center border border-white/20 text-white px-8 py-4 rounded-full text-lg hover:border-white/40 transition-colors">
              Ver como funciona
            </a>
          </div>

          <p className="text-sm text-white/30 mt-6">Criar conta e gerar o teu link é grátis. Sem cartão de crédito.</p>
        </div>
      </section>

      {/* NÚMEROS */}
      <section className="py-16 border-y border-white/5">
        <div className="max-w-5xl mx-auto px-6">
          <p className="text-center text-white/30 text-sm uppercase tracking-widest mb-10">Como funciona na prática</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <div className="text-sm font-semibold text-white/70 leading-snug">Várias profissões suportadas</div>
            </div>
            <div>
              <div className="text-4xl font-bold text-[#c9a84c] mb-2">2 min</div>
              <div className="text-sm text-white/50">Para gerar um orçamento</div>
            </div>
            <div>
              <div className="text-4xl font-bold text-[#c9a84c] mb-2">€29</div>
              <div className="text-sm text-white/50">Para começar</div>
            </div>
            <div>
              <div className="text-sm font-semibold text-white/70 leading-snug">Clientes do teu link são só teus</div>
            </div>
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section id="como-funciona" className="py-32 max-w-6xl mx-auto px-6">
        <div className="text-center mb-20">
          <h2 className="text-4xl md:text-5xl font-bold mb-4">3 passos para começares a receber pedidos</h2>
          <p className="text-white/50 text-lg">Em poucos minutos tens o teu link ativo e pronto a receber clientes.</p>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {[
            {
              step: '01',
              title: 'Crias o teu link profissional',
              desc: 'Recebes um link próprio e partilhas no WhatsApp, Instagram ou onde quiseres.',
              image: '/images/home-steps/step-1-link.jpg',
            },
            {
              step: '02',
              title: 'O cliente envia o pedido',
              desc: 'Responde a perguntas simples, envia fotos e recebe um orçamento estimado.',
              image: '/images/home-steps/step-2-request.jpg',
            },
            {
              step: '03',
              title: 'Recebes o pedido pronto para fechar',
              desc: 'Recebes tudo organizado, com orçamento estimado e contacto direto para responder rapidamente.',
              image: '/images/home-steps/step-3-ready.jpg',
            },
          ].map((item) => (
            <div key={item.step} className="group relative bg-white/3 border border-white/8 rounded-3xl overflow-hidden hover:border-[#c9a84c]/30 transition-colors">
              <div className="relative h-48 overflow-hidden">
                <img src={item.image} alt={item.title} className="w-full h-full object-cover opacity-50 group-hover:opacity-70 group-hover:scale-105 transition-all duration-500" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d0d] via-transparent" />
                <span className="absolute top-4 left-4 text-5xl font-bold text-white/10">{item.step}</span>
              </div>
              <div className="p-6">
                <h3 className="text-xl font-semibold mb-3">{item.title}</h3>
                <p className="text-white/50 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="text-center text-white/30 text-sm mt-14">Em poucos minutos estás pronto para receber clientes.</p>
      </section>

      {/* DIFERENCIAL */}
      <section className="py-24 bg-white/2 border-y border-white/5">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-4xl font-bold mb-4">Duas formas de receber clientes</h2>
            <p className="text-white/50 text-lg max-w-2xl mx-auto">No FaçoPorTi, recebes clientes diretamente pelo teu link e podes aceder a pedidos extra da plataforma.</p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Link pessoal */}
            <div className="bg-[#c9a84c]/5 border border-[#c9a84c]/20 rounded-3xl p-8">
              <h3 className="text-xl font-semibold text-[#c9a84c] mb-2">Pelo teu link profissional</h3>
              <p className="text-white/30 text-sm mb-6">Incluído no plano mensal</p>
              <ul className="space-y-4">
                {[
                  'O cliente entra diretamente no teu link',
                  'O pedido fica associado a ti',
                  'Sem concorrência direta',
                  'Orçamento automático com base nos teus preços',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-3 text-white/80">
                    <span className="text-[#c9a84c]">✓</span> {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* Marketplace */}
            <div className="bg-white/3 border border-white/8 rounded-3xl p-8">
              <h3 className="text-xl font-semibold text-white/70 mb-2">Pelo marketplace</h3>
              <p className="text-white/30 text-sm mb-6">Opcional — pagas por lead</p>
              <ul className="space-y-4">
                {[
                  'O cliente entra diretamente no FaçoPorTi',
                  'O pedido é encaminhado para um profissional ativo e compatível (especialidade e zona)',
                  'Pagas com créditos para veres os dados completos',
                  'Opcional — só compras se quiseres',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-3 text-white/50">
                    <span className="text-white/30">→</span> {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="text-center text-white/30 text-sm mt-10">
            Clientes do teu link são só teus. O marketplace é opcional.
          </p>
        </div>
      </section>

      {/* DASHBOARD */}
      <section className="py-32 max-w-6xl mx-auto px-6">
        <div className="grid md:grid-cols-2 gap-16 items-center">
          <div>
            <h2 className="text-4xl md:text-5xl font-bold mb-4">Tudo organizado num só lugar</h2>
            <p className="text-white/50 text-lg mb-10">Pedidos, orçamento estimado, propostas e acompanhamento — sem confusão no WhatsApp.</p>
            <ul className="space-y-4 mb-10">
              {[
                'Vês todos os pedidos num só painel',
                'Recebes o pedido já preenchido',
                'Confirmas o valor mais rápido',
                'Acompanhas cada cliente até fechar trabalho',
              ].map((item) => (
                <li key={item} className="flex items-center gap-3 text-white/70">
                  <span className="w-5 h-5 rounded-full bg-[#c9a84c]/20 border border-[#c9a84c]/40 flex items-center justify-center flex-shrink-0">
                    <span className="text-[#c9a84c] text-xs">✓</span>
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <Link href="/login?tab=register&role=professional" className="inline-block bg-[#c9a84c] text-black font-semibold px-8 py-4 rounded-full hover:bg-[#e0bf6a] transition-colors">
              Criar conta profissional
            </Link>
          </div>

          <div className="relative rounded-3xl overflow-hidden border border-white/10">
            <img
              src="/images/home-hero/dashboard.jpg"
              alt="Dashboard FaçoPorTi"
              className="w-full opacity-60"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a]/60 via-transparent to-transparent" />
          </div>
        </div>
      </section>

      {/* PREÇOS */}
      <section id="precos" className="py-32 bg-white/2 border-t border-white/5">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-10">
            <h2 className="text-4xl md:text-5xl font-bold mb-4">Preços simples</h2>
            <p className="text-white/50 text-lg">Sem surpresas. Cancelas quando quiseres.</p>
          </div>

          {/* P5 (2026-09-19): seletor Mensal/Anual — só informativo aqui
              (troca os preços mostrados); a escolha real de plano+ciclo é
              feita em /upgrade, depois do login, onde o checkout acontece. */}
          <div className="flex items-center justify-center gap-1 mb-10 p-1 rounded-full mx-auto w-fit"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
            <button
              onClick={() => setPricingCycle('monthly')}
              className="px-5 py-2 rounded-full text-sm font-bold transition-all"
              style={pricingCycle === 'monthly' ? { background: '#c9a84c', color: '#000' } : { color: 'rgba(255,255,255,0.6)' }}
            >
              Mensal
            </button>
            <button
              onClick={() => setPricingCycle('annual')}
              className="px-5 py-2 rounded-full text-sm font-bold transition-all flex items-center gap-2"
              style={pricingCycle === 'annual' ? { background: '#c9a84c', color: '#000' } : { color: 'rgba(255,255,255,0.6)' }}
            >
              Anual
              <span className="text-xs font-black px-2 py-0.5 rounded-full" style={{ background: pricingCycle === 'annual' ? 'rgba(0,0,0,0.2)' : 'rgba(52,211,153,0.15)', color: pricingCycle === 'annual' ? '#000' : '#34d399' }}>
                -15%
              </span>
            </button>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {/* Free */}
            <div className="bg-white/3 border border-white/8 rounded-3xl p-8">
              <h3 className="text-2xl font-bold mb-2">Free</h3>
              <div className="text-4xl font-bold mb-1">€0</div>
              <p className="text-white/40 text-sm mb-8">Para criares o teu perfil</p>
              <ul className="space-y-3 mb-8">
                {[
                  'Conta e perfil profissional',
                  'Link pessoal gratuito',
                  'Recebes pedidos no dashboard',
                  'Pedidos ficam visíveis mas bloqueados',
                ].map((f) => (
                  <li key={f} className="flex items-center gap-3 text-white/60 text-sm">
                    <span className="text-white/30">•</span> {f}
                  </li>
                ))}
              </ul>
              <Link href="/login?tab=register&role=professional" className="block text-center border border-white/20 text-white py-3 rounded-full hover:border-white/40 transition-colors">
                Criar conta grátis
              </Link>
              <p className="text-center text-white/30 text-xs mt-4">Ativa o Starter ou o Pro para abrires os dados completos dos pedidos.</p>
            </div>

            {/* Starter */}
            <div className="bg-white/3 border border-white/8 rounded-3xl p-8">
              <h3 className="text-2xl font-bold mb-2">Starter</h3>
              <div className="text-4xl font-bold mb-1">
                {pricingCycle === 'annual' ? '€295,80' : '€29'}
                <span className="text-lg font-normal text-white/40">{pricingCycle === 'annual' ? '/ano + IVA' : '/mês + IVA'}</span>
              </div>
              <p className="text-white/40 text-sm mb-8">Para começar</p>
              <ul className="space-y-3 mb-8">
                {[
                  'Link profissional',
                  'Até 10 pedidos por mês no teu link',
                  'Orçamentos automáticos',
                  'Pipeline visual',
                  'Acesso ao marketplace',
                  'Pode comprar leads extra',
                ].map((f) => (
                  <li key={f} className="flex items-center gap-3 text-white/60 text-sm">
                    <span className="text-[#c9a84c]">✓</span> {f}
                  </li>
                ))}
              </ul>
              <Link href="/login?tab=register&role=professional" className="block text-center border border-white/20 text-white py-3 rounded-full hover:border-white/40 transition-colors">
                Começar
              </Link>
            </div>

            {/* Pro */}
            <div className="bg-[#c9a84c]/5 border border-[#c9a84c]/30 rounded-3xl p-8 relative">
              <span className="absolute top-4 right-4 text-xs bg-[#c9a84c] text-black font-semibold px-3 py-1 rounded-full">Mais popular</span>
              <h3 className="text-2xl font-bold mb-2">Pro</h3>
              <div className="text-4xl font-bold mb-1">
                {pricingCycle === 'annual' ? '€601,80' : '€59'}
                <span className="text-lg font-normal text-white/40">{pricingCycle === 'annual' ? '/ano + IVA' : '/mês + IVA'}</span>
              </div>
              <p className="text-white/40 text-sm mb-8">Para profissionais a crescer</p>
              <ul className="space-y-3 mb-8">
                {[
                  { label: 'Link profissional', soon: false },
                  { label: 'Até 30 pedidos por mês no teu link', soon: false },
                  { label: 'Follow-up automático', soon: false },
                  { label: 'Notificações de novos pedidos por WhatsApp', soon: false },
                  { label: 'PDF de orçamento', soon: true },
                  { label: 'Estatísticas avançadas', soon: false },
                  { label: 'Suporte prioritário', soon: false },
                ].map((f) => (
                  <li key={f.label} className="flex items-center gap-3 text-white/80 text-sm">
                    <span className="text-[#c9a84c]">✓</span> {f.label}
                    {f.soon && <span className="text-xs px-1.5 py-0.5 rounded font-bold" style={{ background: 'rgba(201,168,76,0.15)', color: '#c9a84c' }}>em breve</span>}
                  </li>
                ))}
              </ul>
              <Link href="/login?tab=register&role=professional" className="block text-center bg-[#c9a84c] text-black font-semibold py-3 rounded-full hover:bg-[#e0bf6a] transition-colors">
                Começar Pro
              </Link>
            </div>
          </div>

          {/* P2 (2026-09-18): créditos do marketplace — página pública,
              mostra os 4 pacotes ditados por Gilson, todos com IVA
              incluído. Fonte única em lib/marketplace-credits.ts, partilhada
              com /creditos (UI autenticada) e a checkout do Stripe — nunca
              duplicar estes números. */}
          <div className="mt-20">
            <div className="text-center mb-8">
              <h3 className="text-2xl md:text-3xl font-bold mb-2">Créditos do marketplace</h3>
              <p className="text-white/50 text-sm">Leads exclusivos desde €{formatEur(CREDIT_PACKS[CREDIT_PACKS.length - 1].perLeadEur)} — IVA incluído.</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {CREDIT_PACKS.map((pack) => (
                <div key={pack.id} className="bg-white/3 border rounded-2xl p-5 text-center"
                  style={pack.highlight ? { borderColor: 'rgba(201,168,76,0.4)', background: 'rgba(201,168,76,0.06)' } : { borderColor: 'rgba(255,255,255,0.08)' }}>
                  <div className="text-lg font-bold text-white">{pack.credits} crédito{pack.credits > 1 ? 's' : ''}</div>
                  <div className="text-2xl font-bold text-[#c9a84c] my-1">€{formatEur(pack.totalEur)}</div>
                  <div className="text-white/40 text-xs">€{formatEur(pack.perLeadEur)}/lead · {pack.discountLabel}</div>
                </div>
              ))}
            </div>
            <p className="text-center text-white/30 text-sm mt-6">
              Todos os preços já incluem IVA. Os créditos não expiram — cada crédito desbloqueia um lead do marketplace. Os pedidos do teu link pessoal contam para o plano, não para os créditos. O marketplace é opcional.
            </p>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-32 max-w-3xl mx-auto px-6">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold mb-4">Perguntas frequentes</h2>
          <p className="text-white/50 text-lg">Tudo o que precisas de saber antes de começar</p>
        </div>

        <div className="space-y-4">
          {HOMEPAGE_FAQ.map((item) => (
            <details key={item.q} className="group bg-white/3 border border-white/8 rounded-2xl overflow-hidden">
              <summary className="flex items-center justify-between px-6 py-5 cursor-pointer list-none font-medium text-white/90 hover:text-white transition-colors">
                {item.q}
                <span className="text-[#c9a84c] text-xl ml-4 group-open:rotate-45 transition-transform duration-200">+</span>
              </summary>
              <p className="px-6 pb-5 text-white/50 leading-relaxed">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* DEPOIMENTO */}
      <section className="py-32 max-w-4xl mx-auto px-6 text-center">
        <div className="relative">
          <div className="text-8xl text-[#c9a84c]/20 font-serif absolute -top-8 left-1/2 -translate-x-1/2">"</div>
          <blockquote className="text-2xl md:text-3xl font-light leading-relaxed text-white/80 mb-8">
            Antes perdia cerca de 30 minutos por pedido a fazer perguntas no WhatsApp. Agora recebo as informações organizadas e só preciso de confirmar o valor.
          </blockquote>
          <div className="flex items-center justify-center gap-4">
            <img
              src="/gilson-depoimento.png"
              alt="Gilson Oliveira"
              className="w-12 h-12 rounded-full object-cover object-center"
            />
            <div className="text-left">
              <div className="font-semibold">Gilson Oliveira</div>
              <div className="text-sm text-white/40">Pintor profissional e fundador do FaçoPorTi</div>
              <div className="text-sm text-white/40">Lisboa</div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="py-32 relative overflow-hidden">
        <div className="absolute inset-0">
          <img
            src="/images/home-hero/cta-background.jpg"
            alt="background"
            className="w-full h-full object-cover opacity-10"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/80 to-[#0a0a0a]" />
        </div>
        <div className="relative z-10 text-center max-w-2xl mx-auto px-6">
          <h2 className="text-4xl md:text-5xl font-bold mb-6">Cria a tua conta e começa a receber pedidos organizados em poucos minutos.</h2>
          <Link href="/login" className="inline-block bg-[#c9a84c] text-black font-semibold px-10 py-4 rounded-full text-lg hover:bg-[#e0bf6a] transition-colors">
            Criar conta profissional
          </Link>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-white/5 py-10 px-6">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <span className="text-lg font-semibold">Faço<span className="text-[#c9a84c]">PorTi</span></span>
          <div className="flex flex-wrap justify-center gap-6">
            <Link href="/sobre" className="text-sm text-white/30 hover:text-white transition-colors">Sobre nós</Link>
            <Link href="/contactos" className="text-sm text-white/30 hover:text-white transition-colors">Contactos</Link>
            <Link href="/privacidade" className="text-sm text-white/30 hover:text-white transition-colors">Privacidade</Link>
            <Link href="/termos" className="text-sm text-white/30 hover:text-white transition-colors">Termos</Link>
            <Link href="/login" className="text-sm text-white/30 hover:text-white transition-colors">Entrar</Link>
          </div>
          <p className="text-sm text-white/20">© 2026 FaçoPorTi</p>
        </div>
      </footer>

    </main>
  )
}
