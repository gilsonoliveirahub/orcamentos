// <link rel="canonical"> escrito à mão, fora do campo `alternates.canonical`
// do Metadata API do Next. Motivo: o Metadata API resolve sempre através de
// `new URL()`, e o construtor URL do WHATWG converte qualquer hostname
// unicode para punycode ASCII automaticamente (confirmado: new URL('https://
// www.façoporti.com').href === 'https://www.xn--faoporti-t0a.com/') — não há
// nenhuma opção de configuração que evite isto, é o comportamento da spec.
// Por isso o canonical gerado por `metadata.alternates.canonical` mostrava
// sempre punycode, mesmo definindo metadataBase com o 'ç' literal.
// Esta tag, por ser só texto/JSX (nunca passa por URL()), preserva o domínio
// como o Gilson quer mostrar aos visitantes/crawlers/redes sociais. Continua
// a resolver para o mesmo servidor (DNS/TLS exigem sempre ASCII, e qualquer
// cliente HTTP converte sozinho antes de ligar) — não é um domínio diferente,
// só a forma como aparece no HTML.
const FACOPORTI_ORIGIN = 'https://www.façoporti.com'

export default function Canonical({ path }: { path: string }) {
  const url = `${FACOPORTI_ORIGIN}${path}`
  return <link rel="canonical" href={url} />
}
