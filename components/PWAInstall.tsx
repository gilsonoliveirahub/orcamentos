'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'

// Mostra-se no máximo uma vez por separador/sessão (sessionStorage, não
// localStorage — volta a aparecer numa sessão nova, mas nunca duas vezes na
// mesma visita). Fixo no TOPO (não no fundo): o rodapé e os CTAs principais
// ficam sempre a meio/fundo da página, por isso um banner fixo em baixo
// tapava-os em todas as páginas; em cima, abaixo da nav (z-50), nunca entra
// em conflito com nenhum dos dois.
const SESSION_KEY = 'pwaInstallDismissedThisSession'

export default function PWAInstall() {
  const [prompt, setPrompt] = useState<any>(null)
  const [show, setShow] = useState(false)

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }

    if (sessionStorage.getItem(SESSION_KEY)) return

    const handler = (e: Event) => {
      e.preventDefault()
      setPrompt(e)
      setShow(true)
    }

    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  function dismiss() {
    setShow(false)
    sessionStorage.setItem(SESSION_KEY, '1')
  }

  async function install() {
    if (!prompt) return
    prompt.prompt()
    const { outcome } = await prompt.userChoice
    if (outcome === 'accepted') dismiss()
  }

  if (!show) return null

  return (
    <div
      className="fixed top-24 left-4 right-4 md:left-auto md:right-4 md:w-96 z-40 rounded-2xl p-4 flex items-center gap-3"
      style={{ background: '#1e2035', border: '1px solid rgba(99,102,241,0.3)', boxShadow: '0 8px 32px rgba(0,0,0,0.6)' }}
    >
      <Image src="/icon-192.png" width={48} height={48} alt="FaçoPorTi" className="rounded-xl flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="font-black text-white text-sm">Instalar FaçoPorTi</div>
        <div className="text-xs text-gray-500">Adicionar ao ecrã principal</div>
      </div>
      <button
        onClick={install}
        className="px-4 py-2 rounded-xl text-sm font-black text-white flex-shrink-0"
        style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}
      >
        Instalar
      </button>
      <button onClick={dismiss} className="text-gray-500 hover:text-gray-300 text-xl leading-none flex-shrink-0">
        &times;
      </button>
    </div>
  )
}
