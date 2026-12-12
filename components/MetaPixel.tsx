'use client'

import { useEffect } from 'react'

const PIXEL_ID = '1217050190848601'

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue?: unknown[][]
  loaded?: boolean
  version?: string
}

declare global {
  interface Window {
    fbq?: Fbq
    _fbq?: Fbq
  }
}

function loadPixel() {
  if (typeof window === 'undefined' || window.fbq) return
  const stub = function (...args: unknown[]) {
    if (stub.callMethod) {
      stub.callMethod(...args)
    } else {
      stub.queue?.push(args)
    }
  } as Fbq
  stub.queue = []
  stub.loaded = true
  stub.version = '2.0'
  window.fbq = stub
  window._fbq = stub
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
  const firstScript = document.getElementsByTagName('script')[0]
  firstScript.parentNode?.insertBefore(script, firstScript)
  window.fbq('init', PIXEL_ID)
  window.fbq('track', 'PageView')
}

function consentAccepted() {
  try {
    return localStorage.getItem('cookie_consent') === 'accepted'
  } catch {
    return false
  }
}

/**
 * Meta Pixel do FaçoPorTi. Só é carregado depois de o visitante aceitar
 * os cookies (o banner guarda 'accepted' em localStorage, chave
 * 'cookie_consent'). Sem consentimento, nenhum evento é enviado à Meta.
 */
export default function MetaPixel() {
  useEffect(() => {
    if (consentAccepted()) loadPixel()
    const onConsent = () => {
      if (consentAccepted()) loadPixel()
    }
    window.addEventListener('cookie-consent-accepted', onConsent)
    window.addEventListener('storage', onConsent)
    return () => {
      window.removeEventListener('cookie-consent-accepted', onConsent)
      window.removeEventListener('storage', onConsent)
    }
  }, [])
  return null
}
