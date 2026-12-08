/*
 * Feuille de résultats d'une journée (impression / PDF).
 * Source unique : la page Journées et le module Classement génèrent EXACTEMENT le même document,
 * quel que soit l'endroit d'où l'impression est lancée.
 */

import { SVG_TROPHY, escapeHtml, openSheet, sheetDocument } from './printSheet.js'

function sc(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isNaN(n) ? null : n
}

export function fmtDayLong(d) {
  if (!d) return '—'
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
  } catch (_) { return d }
}

/** Classement d'une journée à partir des confrontations (aller + retour). */
export function computeDayStandings(matches, roleOf) {
  const agg = new Map()
  const ensure = (id) => {
    if (!agg.has(id)) agg.set(id, { id, J: 0, V: 0, N: 0, D: 0, BP: 0, BC: 0 })
    return agg.get(id)
  }
  const play = (home, away, gh, ga) => {
    const A = ensure(home), B = ensure(away)
    A.J++; B.J++; A.BP += gh; A.BC += ga; B.BP += ga; B.BC += gh
    if (gh > ga) { A.V++; B.D++ } else if (gh < ga) { B.V++; A.D++ } else { A.N++; B.N++ }
  }
  for (const m of (matches || [])) {
    if (!m.p1 || !m.p2 || m.p1 === m.p2) continue
    const a1 = sc(m.a1), a2 = sc(m.a2)
    if (a1 !== null && a2 !== null) play(m.p1, m.p2, a1, a2)
    const r1 = sc(m.r1), r2 = sc(m.r2)
    if (r1 !== null && r2 !== null) play(m.p2, m.p1, r2, r1)
  }
  return [...agg.values()]
    .map((r) => ({ ...r, role: roleOf(r.id), PTS: r.V * 3 + r.N, DIFF: r.BP - r.BC }))
    .sort((a, b) => b.PTS - a.PTS || b.DIFF - a.DIFF || b.BP - a.BP || String(a.id).localeCompare(String(b.id)))
}

function splitAndRank(rows) {
  const main = rows.filter((r) => String(r.role || '').toUpperCase() !== 'INVITE')
  const inv = rows.filter((r) => String(r.role || '').toUpperCase() === 'INVITE')
  main.forEach((r, i) => { r.RANK = i + 1 })
  inv.forEach((r) => { r.RANK = '—' })
  return { main, inv }
}

/** Verdict du barrage, déduit de l'affiche et du gagnant (jamais stocké dans la journée). */
export function barrageVerdict(barrage) {
  const parts = String(barrage?.ids || '').split(/[-–]/).map((s) => s.trim())
  const id1 = parts[0] || '', id2 = parts[1] || ''
  if (!id1 || !id2) return '—'
  if (barrage?.winner === id1) return `${id1} se maintient en D1 · ${id2} reste en D2`
  if (barrage?.winner === id2) return `${id2} monte en D1 · ${id1} est relégué en D2`
  return `Affiche : ${id1} – ${id2}`
}

function renderMatches(matches) {
  if (!matches.length) return '<p class="empty">Aucun match.</p>'
  let h = '<table class="match"><colgroup><col style="width:31%"><col style="width:19%"><col style="width:19%"><col style="width:31%"></colgroup><thead><tr><th class="pl1">Joueur 1</th><th>Aller</th><th>Retour</th><th class="pl2">Joueur 2</th></tr></thead><tbody>'
  for (const m of matches) {
    const a = (m.a1 != null || m.a2 != null) ? `${m.a1 ?? ''} - ${m.a2 ?? ''}` : ''
    const r = (m.r1 != null || m.r2 != null) ? `${m.r1 ?? ''} - ${m.r2 ?? ''}` : ''
    h += `<tr><td class="pl1">${escapeHtml(m.p1 || '')}</td><td class="sc">${escapeHtml(a)}</td><td class="sc">${escapeHtml(r)}</td><td class="pl2">${escapeHtml(m.p2 || '')}</td></tr>`
  }
  return h + '</tbody></table>'
}

function renderStand({ main, inv }, nameOf) {
  if (!main.length && !inv.length) return '<p class="empty">Aucun score saisi.</p>'
  const widths = [8, 33, 7, 7, 7, 7, 7, 7, 9, 8]
  let h = `<table class="stand"><colgroup>${widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr><th>#</th><th class="who">Joueur</th><th>J</th><th>V</th><th>N</th><th>D</th><th>BM</th><th>BC</th><th>Diff</th><th>PTS</th></tr></thead><tbody>`
  const row = (r) => {
    const name = String(nameOf(r.id) || '')
    const sub = name && name !== String(r.id) ? `<small>${escapeHtml(name)}</small>` : ''
    return `<tr><td>${r.RANK}</td><td class="who"><b>${escapeHtml(r.id)}</b>${sub}</td><td>${r.J}</td><td>${r.V}</td><td>${r.N}</td><td>${r.D}</td><td>${r.BP}</td><td>${r.BC}</td><td>${r.DIFF > 0 ? '+' : ''}${r.DIFF}</td><td class="pts">${r.PTS}</td></tr>`
  }
  for (const r of main) h += row(r)
  if (inv.length) {
    h += `<tr class="sep"><td colspan="${widths.length}">Invités (non classés)</td></tr>`
    for (const r of inv) h += row(r)
  }
  return h + '</tbody></table>'
}

function renderDivision(title, matches, champion, roleOf, nameOf) {
  const team = String(champion?.team || '').toUpperCase() || '—'
  return `<section><h2>${title}</h2>`
    + `<div class="champ">${SVG_TROPHY}<div><b>${escapeHtml(champion?.id || '—')}</b>Champion avec ${escapeHtml(team)}</div></div>`
    + '<h3>Classement</h3>' + renderStand(splitAndRank(computeDayStandings(matches, roleOf)), nameOf)
    + '<h3>Scores</h3>' + renderMatches(matches)
    + '</section>'
}

/**
 * Construit le document HTML de la feuille de journée.
 * @param {object} o
 *  - day        'YYYY-MM-DD'
 *  - d1, d2     confrontations (p1, p2, a1, a2, r1, r2)
 *  - champions  { d1: { id, team }, d2: { id, team } }
 *  - barrage    { ids, winner, notes }
 *  - roleOf     (id) => 'MEMBRE' | 'INVITE'
 *  - nameOf     (id) => nom affiché
 *  - logo       data URL du logo (optionnel)
 */
export function buildDaySheetHtml({ day, d1, d2, champions, barrage, roleOf, nameOf, logo }) {
  // Lignes de saisie laissées vides : inutiles sur la feuille
  const filled = (list) => (list || []).filter((m) => m.p1 || m.p2)
  const m1 = filled(d1), m2 = filled(d2)
  const b = barrage || {}
  const divisions = []
  if (m1.length || champions?.d1?.id || !m2.length) divisions.push(renderDivision('Division 1', m1, champions?.d1, roleOf, nameOf))
  if (m2.length || champions?.d2?.id) divisions.push(renderDivision('Division 2', m2, champions?.d2, roleOf, nameOf))
  const compact = Math.max(m1.length, m2.length) > 15

  let html = `<div class="cols${divisions.length === 1 ? ' single' : ''}">${divisions.join('')}</div>`
  html += '<section class="barrage"><h2>Barrage</h2>'
  if (b.ids || b.winner) {
    html += `<p>Affiche : <b>${escapeHtml(b.ids || '—')}</b> &nbsp;|&nbsp; Gagnant : <b>${escapeHtml(b.winner || '—')}</b></p>`
    if (b.winner) html += `<div class="verdict">${escapeHtml(barrageVerdict(b))}</div>`
  } else {
    html += '<p class="empty">Aucun barrage renseigné.</p>'
  }
  const notes = String(b.notes || '').trim()
  if (notes) {
    html += `<div class="notes"><b>Notes :</b><br>${escapeHtml(notes).replace(/\r?\n/g, '<br>')}</div>`
  }
  html += '</section>'
  return sheetDocument({
    title: `Résultats — ${day}`,
    subtitle: `Résultats de la journée du ${fmtDayLong(day)}`,
    logo,
    compact,
    body: html,
  })
}

/** Ouvre la feuille dans un nouvel onglet (impression automatique). Retourne false si le popup est bloqué. */
export function openDaySheet({ logoPath, ...sheet }) {
  return openSheet(logoPath, (logo) => buildDaySheetHtml({ ...sheet, logo }))
}
