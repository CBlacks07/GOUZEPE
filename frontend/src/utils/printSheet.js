/*
 * Socle commun des feuilles imprimables (PDF) : feuille de journée et résultats de tournoi.
 */

export const SVG_TROPHY = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ca8a04" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>'

// A4 portrait, contenu sur deux colonnes.
// Aucune ligne ni aucun classement n'est coupé entre deux pages ; .compact resserre les grosses journées.
export const SHEET_CSS = `
@page{size:A4 portrait;margin:10mm}
*{box-sizing:border-box}
body{margin:0 auto;max-width:188mm;font:11px/1.3 "Segoe UI",Roboto,Arial,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
header{display:flex;align-items:center;gap:10px;padding-bottom:8px;margin-bottom:10px;border-bottom:2px solid #111}
header img{height:40px;max-width:80px;object-fit:contain}
h1{font-size:17px;line-height:1.2;margin:0}
.date{font-size:12px;color:#444;margin-top:2px}
.cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6mm;align-items:start}
.cols.single{grid-template-columns:minmax(0,1fr)}
h2{font-size:13px;margin:0 0 6px;padding:4px 8px;background:#111;color:#fff;break-after:avoid}
h3{font-size:11px;margin:10px 0 4px;break-after:avoid}
table{width:100%;border-collapse:collapse;table-layout:fixed}
thead{display:table-header-group}
tr{break-inside:avoid}
th,td{border:1px solid #bbb;padding:3px 2px;text-align:center;overflow-wrap:anywhere}
th{background:#eee;font-size:10px}
.stand{break-inside:avoid}
.stand .who{text-align:left;padding-left:5px}
.stand .who small{display:block;font-size:9px;color:#555}
.stand .pts{font-weight:700}
.sep td{background:#f5f5f5;font-style:italic}
.match .pl1{text-align:right;padding-right:6px}
.match .pl2{text-align:left;padding-left:6px}
.match td.pl1,.match td.pl2{font-weight:600}
.match td.sc{font-weight:700;white-space:nowrap}
.champ{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid #ca8a04;background:#fffbeb;break-inside:avoid}
.champ svg{flex:none}
.champ b{display:block;font-size:13px}
.champ.lead{margin-bottom:10px}
.cols+.cols{margin-top:12px}
.empty{color:#555;font-style:italic;margin:4px 0}
.barrage{margin-top:12px;break-inside:avoid}
.barrage p{margin:0 0 4px}
.verdict{font-weight:700;font-size:12px}
.notes{margin-top:8px;padding:6px 8px;border:1px solid #bbb;overflow-wrap:anywhere}
.compact th,.compact td{padding-top:1px;padding-bottom:1px}
.compact{font-size:10px}
.compact h3{margin-top:7px}
`

export function escapeHtml(input) {
  return String(input ?? '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]))
}

async function logoDataURL(logoPath) {
  const tryFetch = async (path) => {
    if (!path) return null
    try {
      const r = await fetch(path, { cache: 'no-store' })
      if (!r.ok) return null
      const blob = await r.blob()
      return await new Promise((resolve) => {
        const fr = new FileReader()
        fr.onload = () => resolve(fr.result)
        fr.readAsDataURL(blob)
      })
    } catch (_) {
      return null
    }
  }
  return (await tryFetch(logoPath))
    || (await tryFetch('/assets/logo.png'))
    || (await tryFetch('/assets/icons/apple-touch-icon.png'))
    || (await tryFetch('assets/logo.png'))
    || (await tryFetch('assets/icons/apple-touch-icon.png'))
}

/** Document complet : en-tête du club puis contenu. Lance l'impression à l'ouverture. */
export function sheetDocument({ title, subtitle, logo, compact, body }) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title><style>${SHEET_CSS}</style></head><body${compact ? ' class="compact"' : ''} onload="window.print()">`
    + `<header>${logo ? `<img src="${logo}" alt="">` : ''}<div><h1>GOUZEPE GAMING CLUB</h1><div class="date">${escapeHtml(subtitle)}</div></div></header>`
    + body + '</body></html>'
}

/** Ouvre la feuille dans un nouvel onglet. `build` reçoit le logo (data URL). Retourne false si le popup est bloqué. */
export async function openSheet(logoPath, build) {
  const html = build(await logoDataURL(logoPath))
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  const w = window.open(url, '_blank')
  if (!w) return false
  w.addEventListener('unload', () => URL.revokeObjectURL(url), { once: true })
  return true
}
