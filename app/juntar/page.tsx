import type { Metadata } from 'next'
import JuntarClient from './JuntarClient'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Junta-te ao FaçoPorTi | Profissionais Independentes',
  description: 'Recebe pedidos de orçamento qualificados pelo teu link pessoal, sem concorrência com outros profissionais. Starter a €29/mês.',
}

export default function JuntarPage() {
  return (
    <>
      <Canonical path="/juntar" />
      <JuntarClient />
    </>
  )
}
