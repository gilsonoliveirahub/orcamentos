import type { Metadata } from 'next'
import ComecarClient from './ComecarClient'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Recebe Pedidos Sem Concorrência | FaçoPorTi',
  description: 'Recebe pedidos de orçamento qualificados pelo teu link pessoal, sem concorrência com outros profissionais. Starter a €29/mês.',
}

export default function ComecarPage() {
  return (
    <>
      <Canonical path="/comecar" />
      <ComecarClient />
    </>
  )
}
