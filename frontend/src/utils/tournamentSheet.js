/*
 * Feuille de résultats d'un tournoi (impression / PDF).
 * Source unique pour eFootball et Tekken, côté membre comme côté admin.
 */

import { SVG_TROPHY, escapeHtml, openSheet, sheetDocument } from './printSheet.js'

const FORMATS = {
  single_elimination: 'Élimination simple',
  double_elimination: 'Double élimination',
  round_robin: 'Round Robin',
  groups_knockout: 'Groupes + phase finale',
}
const STATUSES = { live: 'En cours', completed: 'Terminé', archived: 'Archivé', draft: 'Brouillon', cancelled: 'Annulé' }

const toInt = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const isSet = (v) => v !== undefined && v !== null && v !== ''
const isPlayed = (m) => isSet(m.score1) && isSet(m.score2)
const isGroupMatch = (m) => m.group_no !== null && m.group_no !== undefined

function groupLabel(no) {
  const n = Number(no)
  return Number.isFinite(n) && n >= 0 ? String.fromCharCode(65 + n) : '?'
}

const colgroup = (widths) => `<colgroup>${widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup>`

/** Classement aux points. Tekken classe aux victoires : pas de colonnes de buts. */
function standingsTable(rows, game) {
  const goals = game !== 'tekken'
  const widths = goals ? [8, 33, 7, 7, 7, 7, 7, 7, 9, 8] : [10, 40, 10, 10, 10, 10, 10]
  let h = `<table class="stand">${colgroup(widths)}<thead><tr><th>#</th><th class="who">Joueur</th><th>J</th><th>V</th><th>N</th><th>D</th>${goals ? '<th>BM</th><th>BC</th><th>Diff</th>' : ''}<th>PTS</th></tr></thead><tbody>`
  rows.forEach((s, i) => {
    const w = toInt(s.w ?? s.wins), d = toInt(s.d ?? s.draws), l = toInt(s.l ?? s.losses)
    const bf = toInt(s.bf ?? s.goals_for), bc = toInt(s.bc ?? s.goals_against)
    const played = isSet(s.played) ? toInt(s.played) : w + d + l
    const diff = isSet(s.diff) ? toInt(s.diff) : bf - bc
    h += `<tr><td>${i + 1}</td><td class="who"><b>${escapeHtml(s.name)}</b></td><td>${played}</td><td>${w}</td><td>${d}</td><td>${l}</td>`
    if (goals) h += `<td>${bf}</td><td>${bc}</td><td>${diff > 0 ? '+' : ''}${diff}</td>`
    h += `<td class="pts">${toInt(s.pts ?? s.points)}</td></tr>`
  })
  return h + '</tbody></table>'
}

function finalTable(rows) {
  let h = `<table class="stand">${colgroup([10, 40, 10, 10, 30])}<thead><tr><th>#</th><th class="who">Joueur</th><th>V</th><th>D</th><th>Étape</th></tr></thead><tbody>`
  for (const r of rows) {
    h += `<tr><td>${r.rank}</td><td class="who"><b>${escapeHtml(r.player_id || r.name)}</b></td><td>${r.wins}</td><td>${r.losses}</td><td>${escapeHtml(r.stage || '')}</td></tr>`
  }
  return h + '</tbody></table>'
}

function scoresTable(rows, homeAway = false) {
  const widths = homeAway ? [31, 19, 19, 31] : [40, 20, 40]
  let h = `<table class="match">${colgroup(widths)}<thead><tr><th class="pl1">Joueur 1</th>${homeAway ? '<th>Aller</th><th>Retour</th>' : '<th>Score</th>'}<th class="pl2">Joueur 2</th></tr></thead><tbody>`
  for (const r of rows) {
    h += `<tr><td class="pl1">${escapeHtml(r.p1)}</td><td class="sc">${escapeHtml(r.scores[0] || '')}</td>${homeAway ? `<td class="sc">${escapeHtml(r.scores[1] || '')}</td>` : ''}<td class="pl2">${escapeHtml(r.p2)}</td></tr>`
  }
  return h + '</tbody></table>'
}

const singleRow = (m) => ({ p1: m.p1_name || 'TBD', p2: m.p2_name || 'TBD', scores: [`${m.score1} - ${m.score2}`] })

/**
 * Round robin aller/retour : une ligne par confrontation. Le score retour est remis dans
 * l'ordre des joueurs du match aller. Un retour joué avant l'aller reste dans sa colonne.
 */
function homeAwayRows(matches) {
  const pairs = new Map()
  for (const m of matches) {
    const key = [m.p1_name || 'TBD', m.p2_name || 'TBD'].sort().join('||')
    if (!pairs.has(key)) pairs.set(key, [])
    pairs.get(key).push(m)
  }
  return [...pairs.values()].filter((list) => list.some(isPlayed)).map((list) => {
    const p1 = list[0].p1_name || 'TBD', p2 = list[0].p2_name || 'TBD'
    const scores = list.map((m) => {
      if (!isPlayed(m)) return ''
      return (m.p1_name || 'TBD') === p1 ? `${m.score1} - ${m.score2}` : `${m.score2} - ${m.score1}`
    })
    return { p1, p2, scores }
  })
}

/** Scores d'un tableau à élimination, regroupés par tour. */
function roundsHtml(matches, labelOf) {
  const rounds = [...new Set(matches.map((m) => m.round_no))].sort((a, b) => a - b)
  return rounds.map((no, i) => {
    const played = matches.filter((m) => m.round_no === no && isPlayed(m))
    return played.length ? `<h3>${labelOf(i, rounds.length)}</h3>` + scoresTable(played.map(singleRow)) : ''
  }).join('')
}

const knockoutLabel = (i, total) => ['Finale', 'Demi-finales', 'Quarts de finale'][total - 1 - i] || `Tour ${i + 1}`

const section = (title, content) => (content ? `<section><h2>${escapeHtml(title)}</h2>${content}</section>` : '')

function columns(sections) {
  const list = sections.filter(Boolean)
  return list.length ? `<div class="cols${list.length === 1 ? ' single' : ''}">${list.join('')}</div>` : ''
}

/**
 * @param {object} o
 *  - tournament      { name, format, status, winner_name, participants, rr_match_mode }
 *  - game            'efootball' | 'tekken'
 *  - matches         matchs normalisés (p1_name, p2_name, score1, score2, round_no, slot_no, group_no, bracket_side)
 *  - finalStandings  classement final par étape (optionnel)
 *  - rrStandings     classement round robin
 *  - groupStandings  [{ group_no, standings }]
 *  - logo            data URL du logo (optionnel)
 */
export function buildTournamentSheetHtml({ tournament: t, game, matches, finalStandings, rrStandings, groupStandings, logo }) {
  const all = (matches || []).slice().sort((a, b) => (a.round_no - b.round_no) || (a.slot_no - b.slot_no))
  const final = section('Classement final', finalStandings?.length ? finalTable(finalStandings) : '')
  const count = t.participants?.length
  const meta = [game === 'tekken' ? 'Tekken' : 'eFootball', FORMATS[t.format] || t.format, STATUSES[t.status] || t.status, count ? `${count} participants` : '']

  let body = ''
  if (t.winner_name && (t.status === 'completed' || t.status === 'archived')) {
    body += `<div class="champ lead">${SVG_TROPHY}<div><b>${escapeHtml(t.winner_name)}</b>Vainqueur du tournoi</div></div>`
  }

  if (t.format === 'round_robin') {
    const homeAway = t.rr_match_mode === 'home_away'
    const rows = homeAway ? homeAwayRows(all) : all.filter(isPlayed).map(singleRow)
    body += columns([
      section('Classement', rrStandings?.length ? standingsTable(rrStandings, game) : ''),
      section('Scores', rows.length ? scoresTable(rows, homeAway) : ''),
    ])
  } else if (t.format === 'groups_knockout') {
    body += columns([final, section('Phase finale', roundsHtml(all.filter((m) => !isGroupMatch(m)), knockoutLabel))])
    const standings = new Map((groupStandings || []).map((g) => [Number(g.group_no), g.standings || []]))
    const numbers = [...new Set([...standings.keys(), ...all.filter(isGroupMatch).map((m) => Number(m.group_no))])].sort((a, b) => a - b)
    const groups = numbers.map((no) => {
      const rows = standings.get(no) || []
      const played = all.filter((m) => isGroupMatch(m) && Number(m.group_no) === no && isPlayed(m))
      return section(`Groupe ${groupLabel(no)}`,
        (rows.length ? '<h3>Classement</h3>' + standingsTable(rows, game) : '')
        + (played.length ? '<h3>Scores</h3>' + scoresTable(played.map(singleRow)) : ''))
    }).filter(Boolean)
    // Une rangée par paire de groupes : chaque paire reste alignée, même avec des tailles différentes
    for (let i = 0; i < groups.length; i += 2) body += columns(groups.slice(i, i + 2))
  } else if (t.format === 'double_elimination') {
    const side = (s) => all.filter((m) => m.bracket_side === s)
    body += columns([final, section('Grande finale', roundsHtml(side('GF'), (i, n) => (n > 1 ? `Match ${i + 1}` : 'Score')))])
    body += columns([
      section('Tableau principal', roundsHtml(side('W'), (i, n) => (i === n - 1 ? 'Finale du tableau' : `Tour ${i + 1}`))),
      section('Repêchage', roundsHtml(side('L'), (i, n) => (i === n - 1 ? 'Finale du repêchage' : `Tour ${i + 1}`))),
    ])
  } else {
    body += columns([final, section('Scores', roundsHtml(all, knockoutLabel))])
  }

  return sheetDocument({
    title: t.name,
    subtitle: `${t.name} — ${meta.filter(Boolean).join(' · ')}`,
    logo,
    compact: all.length > 30,
    body: body || '<p class="empty">Aucun résultat saisi.</p>',
  })
}

/** Ouvre la feuille dans un nouvel onglet (impression automatique). Retourne false si le popup est bloqué. */
export function openTournamentSheet({ logoPath, ...sheet }) {
  return openSheet(logoPath, (logo) => buildTournamentSheetHtml({ ...sheet, logo }))
}
