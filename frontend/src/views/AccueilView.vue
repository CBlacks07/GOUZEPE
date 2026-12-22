<template>
  <AppLayout :season-label="currentSeason?.name || 'Saison'">
    <div class="home-page">
      <div class="home-content">

      <!-- HERO -->
      <section class="hero-section reveal">
        <!-- GOUZEPE Gaming Club — en haut -->
        <div class="hero-club">
          <span class="hero-club-name">GOUZEPE</span>
          <span class="hero-club-label">Gaming Club</span>
        </div>

        <!-- Bande photos défilante infinie -->
        <div class="hero-photos-track-wrap" aria-hidden="true">
          <div class="hero-photos-track">
            <div
              v-for="(src, i) in [...shuffledPhotos, ...shuffledPhotos]"
              :key="src + i"
              class="hero-photo-frame"
              :style="{ '--fi': i % shuffledPhotos.length }"
            >
              <div class="hero-photo-clip">
                <img :src="src" alt="" class="hero-photo-img" loading="lazy" />
              </div>
            </div>
          </div>
        </div>

        <!-- Corps : texte + visuel -->
        <div class="hero-body">
          <div class="hero-left">
            <h2 class="hero-title">
              Bienvenue au club
              <span class="hero-accent hero-typing">{{ typedText }}<span class="hero-cursor" aria-hidden="true">|</span></span>
            </h2>
            <p class="hero-sub reveal delay-1">Saisons intenses, matchs aller/retour, barrages, duels et classements en temps réel.</p>
            <div class="flex flex-wrap gap-2 reveal delay-2">
              <router-link v-if="latestDay" :to="{ path: '/journees', query: { day: latestDay } }" class="btn-primary">Voir la dernière journée</router-link>
              <router-link to="/classement" class="btn">Classement</router-link>
              <router-link to="/duel" class="btn-ghost">Lancer un duel</router-link>
            </div>
          </div>

          <!-- Visuel animé droite -->
          <div class="hero-visual" aria-hidden="true">
            <div class="hero-ring hero-ring-outer"></div>
            <div class="hero-ring hero-ring-inner"></div>
            <div class="hero-glow"></div>
            <Transition name="hero-img" mode="out-in">
              <div v-if="heroSlides[heroSlideIndex]" :key="heroSlideIndex" :class="['hero-img-wrap', heroSlides[heroSlideIndex].anim]">
                <img :src="heroSlides[heroSlideIndex].src" :alt="heroSlides[heroSlideIndex].alt" class="hero-slide-img" />
              </div>
            </Transition>
            <div class="hero-dots" aria-hidden="true">
              <span v-for="(_, i) in heroSlides" :key="i" :class="['hero-dot', { active: i === heroSlideIndex }]" />
            </div>
          </div>
        </div>
      </section>

      <!-- À la une : la dernière journée, en grand -->
      <section class="gz-section une-sec reveal delay-1" aria-labelledby="une-title">
        <div class="gz-section-head">
          <h2 id="une-title" class="gz-section-title">
            Dernière journée<span v-if="headlineLastPublishedLabel" class="une-date">{{ headlineLastPublishedLabel }}</span>
          </h2>
          <RouterLink v-if="latestDay" :to="{ path: '/journees', query: { day: latestDay } }" class="gz-section-link">Voir les résultats</RouterLink>
        </div>
        <div class="une">
          <p v-if="loadingNews" class="une-muted">Chargement…</p>
          <template v-else>
            <div class="une-champs">
              <div v-for="(item, i) in newsItems" :key="item.title" :class="['une-champ', `d${i + 1}`]">
                <span class="une-champ-label">{{ item.title }}</span>
                <strong class="une-champ-name">{{ item.meta }}</strong>
              </div>
            </div>
            <ul v-if="realFlashes.length" class="une-facts">
              <li v-for="f in realFlashes" :key="f.tag">
                <span class="une-fact-tag">{{ f.tag }}</span>
                <span class="une-fact-text">{{ f.text }}</span>
              </li>
            </ul>
          </template>
        </div>
      </section>

      <!-- Prochaine journée et haut du classement -->
      <div class="une-duo reveal delay-2">
        <section class="gz-section" aria-labelledby="next-title">
          <div class="gz-section-head"><h2 id="next-title" class="gz-section-title">Prochaine journée</h2></div>
          <div class="une-box une-next">
            <p v-if="loadingNextFixture" class="une-muted">Chargement…</p>
            <template v-else>
              <strong class="une-next-date">{{ nextFixtureLabel }}</strong>
              <span v-if="nextFixtureStatus" class="gz-chip une-next-status">{{ nextFixtureStatus }}</span>
              <span v-if="nextFixtureMeta" class="une-muted">{{ nextFixtureMeta }}</span>
              <button v-if="nextFixtureDay" type="button" class="btn une-next-btn" @click="goToDay(nextFixtureDay)">Voir la journée</button>
            </template>
          </div>
        </section>

        <section class="gz-section" aria-labelledby="top-title">
          <div class="gz-section-head">
            <h2 id="top-title" class="gz-section-title">Top 5 du classement</h2>
            <RouterLink to="/classement" class="gz-section-link">Classement complet</RouterLink>
          </div>
          <ol v-if="top5.length" class="une-box une-top">
            <li v-for="(row, i) in top5" :key="row.id">
              <span :class="['une-rank', `r${i + 1}`]">{{ i + 1 }}</span>
              <span class="une-player">
                <strong>{{ row.name || row.id }}</strong>
                <small v-if="row.name && row.name !== row.id">{{ row.id }}</small>
              </span>
              <span class="une-avg">{{ Number(row.moyenne || 0).toFixed(2) }}<small> pts/J</small></span>
            </li>
          </ol>
          <p v-else class="une-box une-muted">Le classement apparaîtra après les premières journées.</p>
        </section>
      </div>

      <!-- Annonces du club (masquées s'il n'y en a pas) -->
      <NewsAnnouncements class="reveal delay-2" />

      </div><!-- /home-content -->
    </div><!-- /home-page -->
  </AppLayout>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import NewsAnnouncements from '@/components/NewsAnnouncements.vue'
import { useAuthStore } from '@/stores/auth'
import { useAPI } from '@/composables/useAPI'
import { sc } from '@/composables/usePronostics'
import { loadHomeMedia } from '@/composables/useClubMedia'
import { useSiteSettings } from '@/stores/siteSettings'
import { onRealtimeEvent } from '@/composables/useRealtimeSocket'

const auth   = useAuthStore()
const api    = useAPI()
const site   = useSiteSettings()
const router = useRouter()

/* ====== State ====== */
const currentSeason   = ref(null)
const allPlayers      = ref([])
const playersRoleMap  = ref(new Map()) // id -> 'MEMBRE' | 'INVITE'

// News
const loadingNews       = ref(false)
const newsItems         = ref([])
const loadingNextFixture = ref(false)
const nextFixtureLabel  = ref('Prochaine journée')
const nextFixtureStatus = ref('')
const nextFixtureDay    = ref('')
const nextFixtureMeta   = ref('')
const nextFixtureTournaments = ref([])
const recentConfirmedDays = ref([])
const headlineFlashes   = ref([])
const headlineFlashIndex = ref(0)

// Pronostics
const seasonStandings   = ref([])   // classement saison complet (moyenne par joueur)
const nextPayloadRef    = ref(null) // payload de la prochaine journée
const knownDaysCount    = ref(0)    // nb de journées connues (pour le seuil de classement)
let realtimeOffSeasonChanged = null
let realtimeOffTournamentChanged = null
let realtimeOffDayConfirmed = null

// Hero
const heroWords = ['Intensité', 'Compétition', 'Gloire']
const typedText = ref('')
let typingActive = false

function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function runTypingLoop() {
  typingActive = true
  let wordIdx = 0
  while (typingActive) {
    const word = heroWords[wordIdx]
    for (let i = 0; i <= word.length; i++) {
      if (!typingActive) return
      typedText.value = word.slice(0, i)
      await sleep(90)
    }
    await sleep(1800)
    for (let i = word.length; i >= 0; i--) {
      if (!typingActive) return
      typedText.value = word.slice(0, i)
      await sleep(52)
    }
    await sleep(320)
    wordIdx = (wordIdx + 1) % heroWords.length
  }
}

const shuffledPhotos = ref([])
const heroSlides     = ref([])

const heroSlideIndex = ref(0)
let heroSlideTimer = null
let cardsInsightsTimer = null

// Temps forts réels de la dernière journée (sans les messages d'attente)
const realFlashes = computed(() => headlineFlashes.value.filter((f) => f.tag !== 'À la une'))
const latestDay = computed(() => recentConfirmedDays.value[0]?.date || '')
// Haut du classement : membres ayant joué assez de journées (même seuil que la page Classement)
const top5 = computed(() => {
  const min = knownDaysCount.value ? Math.ceil(knownDaysCount.value * 0.25) : 0
  return seasonStandings.value
    .filter((row) => inferRoleForPlayer(row.id) !== 'INVITE' && Number(row.participations || 0) >= min)
    .sort((a, b) => Number(b.moyenne || 0) - Number(a.moyenne || 0) || Number(b.total || 0) - Number(a.total || 0))
    .slice(0, 5)
})
const headlineLastPublishedLabel = computed(() => {
  const d = recentConfirmedDays.value[0]?.date
  return d ? fmtDate(d) : ''
})

/* ====== Pronostics : course au titre + prédictions journée + forme ====== */
// On affiche l'identifiant du joueur (player_id), pas le nom.
function labelOf(token) {
  return String(token || '')
}

async function loadStandings() {
  try {
    const { data } = await api.get('/standings')
    seasonStandings.value = Array.isArray(data.standings) ? data.standings : []
  } catch (_) {
    seasonStandings.value = []
  }
}

/* ====== Helpers ====== */
function fmtDate(d) {
  if (!d) return '—'
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', {
      weekday: 'long', day: '2-digit', month: 'long', year: 'numeric'
    })
  } catch (_) { return d }
}

function inferRoleForPlayer(id) {
  const key = String(id || '')
  if (!key) return 'MEMBRE'
  if (key.startsWith('G_')) return 'INVITE'
  return playersRoleMap.value.get(key) || 'MEMBRE'
}

function formatTournamentDateTime(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function tournamentFormatLabel(format) {
  return {
    single_elimination: 'Elimination simple',
    double_elimination: 'Double elimination',
    round_robin: 'Round Robin',
    groups_knockout: 'Groupes + Finales'
  }[format] || format || 'Tournoi'
}

function tournamentStatusLabel(status) {
  return {
    draft: 'Brouillon',
    live: 'LIVE',
    completed: 'Terminé',
    archived: 'Archivé'
  }[status] || String(status || '').trim() || '—'
}

function extractInviteIdsFromPayload(payload) {
  const ids = new Set((payload?.tempGuests || []).map(g => String(g.player_id)))
  const scan = (matches) => {
    for (const m of matches || []) {
      for (const id of [m.p1, m.p2]) {
        if (!id) continue
        const key = String(id)
        if (key.startsWith('G_')) ids.add(key)
      }
    }
  }
  scan(payload?.d1)
  scan(payload?.d2)
  return [...ids]
}

/* ====== Navigation ====== */
function goToDay(day) {
  router.push({ path: '/journees', query: { day } })
}

/* ====== Realtime ====== */
function bindRealtimeListeners() {
  realtimeOffDayConfirmed = onRealtimeEvent('day:confirmed', async () => {
    await loadHeadline()
    await loadNextFixture()
  })

  realtimeOffTournamentChanged = onRealtimeEvent('tournament:changed', async () => {
    await loadNextFixture()
  })

  realtimeOffSeasonChanged = onRealtimeEvent('season:changed', async () => {
    await loadHeadline()
    await loadNextFixture()
  })
}

function unbindRealtimeListeners() {
  if (realtimeOffDayConfirmed) realtimeOffDayConfirmed()
  if (realtimeOffTournamentChanged) realtimeOffTournamentChanged()
  if (realtimeOffSeasonChanged) realtimeOffSeasonChanged()
  realtimeOffDayConfirmed = null
  realtimeOffTournamentChanged = null
  realtimeOffSeasonChanged = null
}

/* ====== Lifecycle ====== */
onMounted(async () => {
  await Promise.all([loadSeason(), loadPlayers(), loadStandings()])
  bindRealtimeListeners()
  await loadHeadline()
  await loadNextFixture()
  runTypingLoop()

  // Médias de l'accueil : URLs du CMS (Cloudinary) sinon découverte auto des assets.
  const media = await loadHomeMedia(site.settings, 'efootHome')
  shuffledPhotos.value = media.photos
  heroSlides.value = media.slides

  if (heroSlides.value.length) {
    heroSlideTimer = setInterval(() => {
      heroSlideIndex.value = (heroSlideIndex.value + 1) % heroSlides.value.length
    }, 3600)
  }
})

onUnmounted(() => {
  typingActive = false
  if (heroSlideTimer) clearInterval(heroSlideTimer)
  if (cardsInsightsTimer) clearInterval(cardsInsightsTimer)
  unbindRealtimeListeners()
})

/* ====== API calls ====== */
async function loadSeason() {
  try {
    const { data } = await api.get('/season/current')
    currentSeason.value = data
  } catch (_) {}
}

async function loadPlayers() {
  try {
    const { data } = await api.get('/players')
    allPlayers.value = data.players || []
    playersRoleMap.value = new Map(
      (data.players || []).map(p => [String(p.player_id), (p.role || 'MEMBRE').toUpperCase()])
    )
  } catch (_) {}
}

async function fetchRecentConfirmedDays(days, limit = Number.POSITIVE_INFINITY) {
  const out = []
  const max = Number.isFinite(limit) ? Math.max(0, limit) : Number.POSITIVE_INFINITY
  for (let i = days.length - 1; i >= 0 && out.length < max; i--) {
    try {
      const { data } = await api.get(`/matchdays/${days[i]}`)
      out.push({ date: days[i], payload: data })
    } catch (_) {}
  }
  return out
}

// Temps forts de la dernière journée publiée (récap "À la une").
function buildHeadlineFlashes(recentDays) {
  const latest = (recentDays || [])[0]
  const p = latest?.payload
  if (!p) return [{ tag: 'À la une', text: 'Publie une journée pour afficher les temps forts.' }]

  const flashes = []
  const allMatches = [...(p.d1 || []), ...(p.d2 || [])].filter(m => m?.p1 && m?.p2)

  // Carton du jour : plus large écart sur une manche
  let best = null
  for (const m of allMatches) {
    const legs = [
      { a: sc(m.a1), b: sc(m.a2) },
      { a: sc(m.r1), b: sc(m.r2) },
    ]
    for (const leg of legs) {
      if (leg.a === null || leg.b === null) continue
      const margin = Math.abs(leg.a - leg.b)
      if (margin <= 0) continue
      if (!best || margin > best.margin) {
        const p1Win = leg.a > leg.b
        best = {
          margin,
          winner: p1Win ? m.p1 : m.p2,
          loser: p1Win ? m.p2 : m.p1,
          wScore: Math.max(leg.a, leg.b),
          lScore: Math.min(leg.a, leg.b),
        }
      }
    }
  }
  if (best) {
    flashes.push({ tag: 'Carton du jour', text: `${labelOf(best.winner)} s'impose ${best.wScore}–${best.lScore} face à ${labelOf(best.loser)}.` })
  }

  // Buteur & patron du jour (membres uniquement, pour ne pas doublonner les invités)
  const agg = [...computeStandingsSimple(p.d1 || []), ...computeStandingsSimple(p.d2 || [])]
    .filter(r => inferRoleForPlayer(r.id) !== 'INVITE')
  if (agg.length) {
    const scorer = agg.slice().sort((a, b) => Number(b.BP || 0) - Number(a.BP || 0))[0]
    if (scorer && Number(scorer.BP || 0) > 0) {
      flashes.push({ tag: 'Buteur du jour', text: `${labelOf(scorer.id)} a fait trembler les filets : ${scorer.BP} but(s) sur la journée.` })
    }
    const boss = agg.slice().sort((a, b) =>
      Number(b.V || 0) - Number(a.V || 0) || (Number(b.BP || 0) - Number(b.BC || 0)) - (Number(a.BP || 0) - Number(a.BC || 0)))[0]
    if (boss && Number(boss.V || 0) > 0) {
      flashes.push({ tag: 'En patron', text: `${labelOf(boss.id)} a dominé sa journée (${boss.V} victoire(s)).` })
    }
  }

  if (!flashes.length) flashes.push({ tag: 'À la une', text: 'Journée publiée — temps forts à venir.' })
  return flashes
}

/* ====== News (À la une) ====== */
async function loadHeadline() {
  loadingNews.value = true
  try {
    if (!currentSeason.value?.id) {
      newsItems.value = [{ title: 'À la une', meta: 'Aucune saison active' }]
      headlineFlashes.value = [{ tag: 'À la une', text: 'Active une saison pour générer les tendances.' }]
      return
    }

    const { data: daysData } = await api.get(`/seasons/${currentSeason.value.id}/matchdays`)
    const days = (daysData.days || []).sort()
    if (!days.length) {
      newsItems.value = [{ title: 'À la une', meta: 'Aucune journée planifiée' }]
      headlineFlashes.value = [{ tag: 'À la une', text: 'Ajoute une première journée pour alimenter les highlights.' }]
      return
    }

    recentConfirmedDays.value = await fetchRecentConfirmedDays(days, days.length)
    const latest = recentConfirmedDays.value[0]
    if (!latest?.payload) {
      newsItems.value = [{ title: 'À la une', meta: 'Aucune journée publiée' }]
      headlineFlashes.value = [{ tag: 'À la une', text: 'Publie la prochaine journée pour afficher les tendances.' }]
      return
    }

    const st1 = computeStandingsSimple(latest.payload.d1 || []).filter(r => inferRoleForPlayer(r.id) !== 'INVITE')
    const st2 = computeStandingsSimple(latest.payload.d2 || []).filter(r => inferRoleForPlayer(r.id) !== 'INVITE')
    const fallbackChampionD1 = st1[0]?.id || '—'
    const fallbackChampionD2 = st2[0]?.id || '—'

    const championD1Label = latest.payload.champions?.d1?.id
      ? latest.payload.champions.d1.id + (latest.payload.champions.d1.team ? ` (${latest.payload.champions.d1.team})` : '')
      : fallbackChampionD1
    const championD2Label = latest.payload.champions?.d2?.id
      ? latest.payload.champions.d2.id + (latest.payload.champions.d2.team ? ` (${latest.payload.champions.d2.team})` : '')
      : fallbackChampionD2

    newsItems.value = [
      { title: 'Champion D1', meta: championD1Label },
      { title: 'Champion D2', meta: championD2Label }
    ]

    headlineFlashes.value = buildHeadlineFlashes(recentConfirmedDays.value)
    headlineFlashIndex.value = 0
  } catch (_) {
    newsItems.value = [{ title: 'À la une', meta: 'Erreur de chargement' }]
    headlineFlashes.value = [{ tag: 'À la une', text: 'Impossible de calculer les highlights pour le moment.' }]
  } finally {
    loadingNews.value = false
  }
}

function computeStandingsSimple(matches) {
  const agg = new Map()
  const ensure = id => { if (!agg.has(id)) agg.set(id, { id, V: 0, N: 0, D: 0, BP: 0, BC: 0 }); return agg.get(id) }
  for (const m of matches) {
    if (!m.p1 || !m.p2) continue
    const a1 = sc(m.a1), a2 = sc(m.a2), r1 = sc(m.r1), r2 = sc(m.r2)
    if (a1 !== null && a2 !== null) {
      const A = ensure(m.p1), B = ensure(m.p2)
      if (a1 > a2) { A.V++; B.D++ } else if (a1 < a2) { B.V++; A.D++ } else { A.N++; B.N++ }
      A.BP += a1; A.BC += a2; B.BP += a2; B.BC += a1
    }
    if (r1 !== null && r2 !== null) {
      const A = ensure(m.p2), B = ensure(m.p1)
      if (r2 > r1) { A.V++; B.D++ } else if (r2 < r1) { B.V++; A.D++ } else { A.N++; B.N++ }
      A.BP += r2; A.BC += r1; B.BP += r1; B.BC += r2
    }
  }
  return [...agg.values()]
    .map(r => ({ ...r, PTS: r.V * 3 + r.N, DIFF: r.BP - r.BC }))
    .sort((a, b) => b.PTS - a.PTS || b.DIFF - a.DIFF || b.BP - a.BP)
}

/* ====== Next fixture ====== */
async function loadNextFixture() {
  loadingNextFixture.value = true
  nextFixtureMeta.value = ''
  nextFixtureTournaments.value = []
  try {
    const now = new Date()
    const dow = now.getDay()
    const add = ((6 - dow + 7) % 7) || 7
    const next = new Date(now)
    next.setDate(now.getDate() + add)
    const y = next.getFullYear()
    const m = String(next.getMonth() + 1).padStart(2, '0')
    const d = String(next.getDate()).padStart(2, '0')
    const target = `${y}-${m}-${d}`

    nextFixtureLabel.value = next.toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })

    // Charger d'abord la liste des journées connues de la saison
    let knownDays = []
    if (currentSeason.value?.id) {
      try {
        const { data: daysData } = await api.get(`/seasons/${currentSeason.value.id}/matchdays`)
        knownDays = daysData.days || []
        knownDaysCount.value = knownDays.length
        if (!recentConfirmedDays.value.length) {
          recentConfirmedDays.value = await fetchRecentConfirmedDays([...knownDays].sort(), knownDays.length)
        }
      } catch (_) {}
    }

    let payload = null
    if (knownDays.includes(target)) {
      try {
        const { data } = await api.get(`/matchdays/${target}`)
        nextFixtureStatus.value = 'Journée confirmée'
        nextFixtureDay.value = target
        payload = data
      } catch (_) {}
    } else {
      try {
        const { data } = await api.get(`/matchdays/draft/${target}`)
        nextFixtureStatus.value = 'Brouillon disponible'
        nextFixtureDay.value = target
        payload = data.payload || null
      } catch (_) {
        nextFixtureStatus.value = 'Pas encore créée'
        nextFixtureDay.value = ''
      }
    }

    // Tournois membre programmés le même jour
    try {
      const { data: tournamentDay } = await api.get(`/tournaments/member/day/${target}`)
      nextFixtureTournaments.value = Array.isArray(tournamentDay?.tournaments) ? tournamentDay.tournaments : []
    } catch (_) {
      nextFixtureTournaments.value = []
    }

    const tournamentCount = nextFixtureTournaments.value.length
    if (!payload && tournamentCount > 0) {
      nextFixtureStatus.value = 'Tournoi programmé'
      nextFixtureDay.value = target
    }

    if (payload) {
      const matchCount = (payload.d1?.length || 0) + (payload.d2?.length || 0)
      const inviteCount = extractInviteIdsFromPayload(payload).length
      nextFixtureMeta.value = `${matchCount} confrontation(s) prévues${inviteCount ? ` • ${inviteCount} invité(s)` : ''}${tournamentCount ? ` • ${tournamentCount} tournoi(s)` : ''}`
    } else if (tournamentCount > 0) {
      nextFixtureMeta.value = `${tournamentCount} tournoi(s) membre programmé(s)`
    } else {
      nextFixtureMeta.value = 'Aucune confrontation enregistrée pour le moment'
    }
    nextPayloadRef.value = payload
  } catch (_) {
  } finally {
    loadingNextFixture.value = false
  }
}
</script>

<style scoped>
.home-page {
  position: relative;
  width: 100%;
  min-height: calc(100dvh - 64px);
  overflow: hidden;
}

.home-content {
  position: relative;
  z-index: 1;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: clamp(14px, 2.2vw, 30px);
}

.home-content :deep(.card) {
  transition: transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease;
}

.home-content :deep(.card:hover) {
  transform: translateY(-2px);
  box-shadow: 0 16px 34px rgba(2, 6, 23, 0.24);
  border-color: color-mix(in srgb, var(--border) 70%, #60a5fa 30%);
}

/* ── Hero section ── */
.hero-section {
  width: 100%;
  padding: clamp(18px, 3vw, 36px);
  border: 1px solid var(--border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--panel) 78%, transparent);
  backdrop-filter: blur(5px);
  margin-bottom: 16px;
  display: flex;
  flex-direction: column;
  gap: clamp(12px, 2vw, 20px);
}

/* ── Corps : texte + visuel côte à côte ── */
.hero-body {
  display: flex;
  align-items: center;
  gap: clamp(20px, 4vw, 48px);
}

.hero-left {
  flex: 1 1 0;
  min-width: 0;
}

/* ── Visuel animé ── */
.hero-visual {
  flex: 0 0 clamp(160px, 28vw, 340px);
  height: clamp(160px, 28vw, 340px);
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Anneaux rotatifs */
.hero-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid transparent;
  pointer-events: none;
}
.hero-ring-outer {
  border-color: rgba(22, 163, 74, 0.22);
  animation: ring-cw 12s linear infinite;
  box-shadow: 0 0 18px rgba(22, 163, 74, 0.08);
}
.hero-ring-outer::before {
  content: '';
  position: absolute;
  top: -4px; left: 40%;
  width: 8px; height: 8px;
  border-radius: 50%;
  background: #16a34a;
  box-shadow: 0 0 10px 3px rgba(22, 163, 74, 0.6);
}
.hero-ring-inner {
  inset: 18px;
  border-color: rgba(59, 130, 246, 0.18);
  animation: ring-ccw 9s linear infinite;
}
.hero-ring-inner::before {
  content: '';
  position: absolute;
  bottom: -4px; right: 38%;
  width: 6px; height: 6px;
  border-radius: 50%;
  background: #3b82f6;
  box-shadow: 0 0 8px 2px rgba(59, 130, 246, 0.55);
}

/* Halo de fond */
.hero-glow {
  position: absolute;
  inset: 15%;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(22, 163, 74, 0.18) 0%, transparent 72%);
  animation: glow-pulse 3.5s ease-in-out infinite;
  pointer-events: none;
}

/* Conteneur image — remplit le cercle intérieur */
.hero-img-wrap {
  position: relative;
  z-index: 2;
  width: calc(100% - 44px);
  height: calc(100% - 44px);
  border-radius: 50%;
  overflow: hidden;
  box-shadow: 0 0 32px rgba(22, 163, 74, 0.28);
}
.hero-slide-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  display: block;
}

/* Animation par slide */
.slide-float .hero-slide-img { animation: float-anim 4s ease-in-out infinite; }
.slide-zoom  .hero-slide-img { animation: zoom-pulse 3.5s ease-in-out infinite; }
.slide-spin  .hero-slide-img { animation: spin-float 7s ease-in-out infinite; }
.slide-drift .hero-slide-img { animation: drift-anim 5s ease-in-out infinite; }

/* Dots */
.hero-dots {
  position: absolute;
  bottom: -18px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  z-index: 3;
}
.hero-dot {
  width: 6px; height: 6px;
  border-radius: 50%;
  background: rgba(148, 163, 184, 0.4);
  transition: background 0.3s, transform 0.3s;
}
.hero-dot.active {
  background: var(--green);
  transform: scale(1.35);
  box-shadow: 0 0 6px rgba(22, 163, 74, 0.6);
}

/* ── Transitions image ── */
.hero-img-enter-active { animation: img-in  0.65s cubic-bezier(0.22,1,0.36,1) both; }
.hero-img-leave-active { animation: img-out 0.4s ease both; }

/* ── Keyframes ── */
@keyframes ring-cw  { from { transform: rotate(0deg); }   to { transform: rotate(360deg); } }
@keyframes ring-ccw { from { transform: rotate(0deg); }   to { transform: rotate(-360deg); } }

@keyframes glow-pulse {
  0%, 100% { opacity: 0.6; transform: scale(1); }
  50%       { opacity: 1;   transform: scale(1.12); }
}
@keyframes float-anim {
  0%, 100% { transform: translateY(0); }
  50%       { transform: translateY(-14px); }
}
@keyframes zoom-pulse {
  0%, 100% { transform: scale(1);    filter: drop-shadow(0 8px 24px rgba(22,163,74,.35)); }
  50%       { transform: scale(1.07); filter: drop-shadow(0 12px 32px rgba(22,163,74,.55)); }
}
@keyframes spin-float {
  0%   { transform: translateY(0)    rotate(0deg); }
  25%  { transform: translateY(-8px) rotate(5deg); }
  50%  { transform: translateY(-14px) rotate(0deg); }
  75%  { transform: translateY(-6px) rotate(-5deg); }
  100% { transform: translateY(0)    rotate(0deg); }
}
@keyframes drift-anim {
  0%, 100% { transform: translateX(0); }
  50%       { transform: translateX(10px); }
}
@keyframes img-in {
  from { opacity: 0; transform: scale(0.88) translateY(14px); }
  to   { opacity: 1; transform: scale(1)    translateY(0); }
}
@keyframes img-out {
  from { opacity: 1; transform: scale(1); }
  to   { opacity: 0; transform: scale(1.06) translateY(-10px); }
}

/* Cache le visuel sur très petit écran */
@media (max-width: 540px) {
  .hero-visual { display: none; }
}

/* === Bande photos défilante infinie === */
.hero-photos-track-wrap {
  overflow: hidden;
  padding: 10px 0;
  mask-image: linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%);
  -webkit-mask-image: linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%);
}

.hero-photos-track-wrap:hover .hero-photos-track {
  animation-play-state: paused;
}

.hero-photos-track {
  display: flex;
  gap: 14px;
  width: max-content;
  animation: photo-scroll 28s linear infinite;
}

@keyframes photo-scroll {
  0%   { transform: translateX(0); }
  100% { transform: translateX(-50%); }
}

/* frame : gère seulement le flottement */
.hero-photo-frame {
  flex: 0 0 clamp(90px, 10vw, 130px);
  height: clamp(90px, 10vw, 130px);
  animation: photo-float calc(3s + var(--fi, 0) * 0.4s) ease-in-out infinite alternate;
  animation-delay: calc(var(--fi, 0) * -0.35s);
  will-change: transform;
  z-index: 1;
}

.hero-photo-frame:hover {
  animation-play-state: paused;
  z-index: 5;
}

.hero-photo-frame:hover .hero-photo-clip {
  box-shadow: 0 10px 32px rgba(22, 163, 74, 0.4);
  border-color: rgba(22, 163, 74, 0.5);
  transform: scale(1.1);
}

/* clip : gère le masque, la bordure et le contenu */
.hero-photo-clip {
  width: 100%;
  height: 100%;
  border-radius: 12px;
  overflow: hidden;
  border: 2px solid rgba(255, 255, 255, 0.07);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  transition: transform 0.3s ease, box-shadow 0.3s ease, border-color 0.3s ease;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

@keyframes photo-float {
  0%   { transform: translateY(-5px) rotate(-1.5deg); }
  50%  { transform: translateY(2px)  rotate(0.5deg);  }
  100% { transform: translateY(6px)  rotate(1.8deg);  }
}

.hero-photo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  object-position: center;
  display: block;
  background: #ffffff;
}

/* === GOUZEPE Gaming Club === */
.hero-club {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.hero-club-name {
  display: inline;
  font-size: clamp(26px, 3.8vw, 48px);
  font-weight: 900;
  letter-spacing: -0.02em;
  background: linear-gradient(105deg, #16a34a 0%, #4ade80 30%, #22d3ee 58%, #60a5fa 80%, #16a34a 100%);
  background-size: 300% 100%;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  animation: club-reveal 0.65s cubic-bezier(0.16, 1, 0.3, 1) both,
             shimmer-club 4.5s linear 0.8s infinite;
}

.hero-club-label {
  display: inline;
  font-size: clamp(12px, 1.6vw, 18px);
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--text);
  opacity: 0.72;
  animation: club-reveal 0.65s cubic-bezier(0.16, 1, 0.3, 1) 0.18s both;
}

@keyframes club-reveal {
  from { opacity: 0; transform: translateY(18px); }
  to   { opacity: 1; transform: translateY(0); }
}

@keyframes shimmer-club {
  0%   { background-position: 300% 0; }
  100% { background-position: -300% 0; }
}

/* === Bienvenue au club === */
.hero-title {
  margin: 0;
  font-size: clamp(20px, 3vw, 36px);
  line-height: 1.12;
  font-weight: 800;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px;
}

.hero-accent {
  color: var(--green);
  text-shadow: 0 8px 22px color-mix(in srgb, var(--green) 35%, transparent);
}

.hero-sub {
  margin: 12px 0 0;
  max-width: none;
  color: var(--muted);
  font-size: clamp(14px, 1.8vw, 18px);
}

:root.light .hero-section {
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: none;
}

:root.light .hero-sub {
  color: #475569;
}

:root.light .home-content :deep(.card) {
  background: rgba(255, 255, 255, 0.94);
  border-color: rgba(148, 163, 184, 0.28);
}

:root.light .home-content :deep(.card:hover) {
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.12);
}

:root.light .insight-box {
  border-color: rgba(59, 130, 246, 0.3);
  background: linear-gradient(140deg, rgba(59, 130, 246, 0.09), rgba(2, 132, 199, 0.04));
}

:root.light .insight-box--alt {
  border-color: rgba(22, 163, 74, 0.28);
  background: linear-gradient(140deg, rgba(34, 197, 94, 0.1), rgba(14, 116, 144, 0.04));
}

:root.light .insight-text {
  color: #1f2937;
}

.hero-typing {
  white-space: nowrap;
  display: inline;
}

.hero-cursor {
  display: inline-block;
  margin-left: 1px;
  color: var(--green);
  font-weight: 400;
  animation: cursor-blink 0.75s step-end infinite;
}

@keyframes cursor-blink {
  0%, 100% { opacity: 1; }
  50%       { opacity: 0; }
}


@keyframes pulse-live {
  0%,
  100% { box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.24); }
  50% { box-shadow: 0 0 0 8px rgba(22, 163, 74, 0); }
}

@media (prefers-reduced-motion: reduce) {
  .reveal,
  .delay-1,
  .delay-2 {
    animation: none !important;
  }

  .home-content :deep(.card),
  .hero-cursor {
    transition: none !important;
    animation: none !important;
  }
}

/* ====== Une : dernière journée, prochaine journée, top 5 ====== */
/* Bandeau allégé : photos plus petites, logo réduit, moins de marge */
.hero-section { padding: clamp(16px, 2.4vw, 28px); }
.hero-photo-frame { flex-basis: clamp(64px, 6.5vw, 92px); height: clamp(64px, 6.5vw, 92px); }
.hero-photos-track-wrap { padding: 6px 0; margin-bottom: .5rem; }
.hero-visual { flex-basis: clamp(120px, 13vw, 170px); height: clamp(120px, 13vw, 170px); }
.hero-dots { display: none; }
.une-sec, .une-duo { margin-top: 2rem; }
.une-date { margin-left: .6rem; font-family: var(--font-body); font-size: .95rem; font-weight: 500; color: var(--muted); text-transform: none; }
.une-date::first-letter { text-transform: uppercase; }
.une {
  display: grid; gap: 1.5rem; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); align-items: start;
  padding: 1.5rem; border-radius: 18px; background: var(--panel); border: 1px solid var(--border-soft);
}
.une-champs { display: grid; gap: 1rem; }
.une-champ { padding-left: 1rem; border-left: 3px solid var(--border); }
.une-champ.d1 { border-left-color: #22c55e; }
.une-champ.d2 { border-left-color: #5f8dff; }
.une-champ-label { display: block; font-size: .78rem; font-weight: 600; color: var(--muted); }
.une-champ-name { display: block; font-family: var(--font-title); font-size: clamp(1.5rem, 3vw, 2.1rem); line-height: 1.1; overflow-wrap: anywhere; }
.une-facts { list-style: none; margin: 0; padding: 0; display: grid; gap: .85rem; }
.une-facts li { display: grid; gap: .15rem; padding-bottom: .85rem; border-bottom: 1px solid var(--border-soft); }
.une-facts li:last-child { border-bottom: 0; padding-bottom: 0; }
.une-fact-tag { font-size: .72rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--accent-l); }
.une-fact-text { font-size: .95rem; }
.une-muted { margin: 0; color: var(--muted); font-size: .9rem; }

.une-duo { display: grid; gap: 1.5rem; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); align-items: start; }
.une-box { padding: 1.25rem 1.5rem; border-radius: 18px; background: var(--panel); border: 1px solid var(--border-soft); }
.une-next { display: flex; flex-direction: column; align-items: flex-start; gap: .5rem; }
.une-next-date { font-family: var(--font-title); font-size: 1.5rem; line-height: 1.15; }
.une-next-date::first-letter { text-transform: uppercase; }
.une-next-btn { margin-top: .5rem; }

.une-top { list-style: none; margin: 0; padding: .5rem 1.5rem; }
.une-top li { display: flex; align-items: center; gap: .9rem; padding: .7rem 0; border-bottom: 1px solid var(--border-soft); }
.une-top li:last-child { border-bottom: 0; }
.une-rank { width: 1.75rem; height: 1.75rem; flex: none; display: inline-grid; place-items: center; border-radius: 50%; font-size: .8rem; font-weight: 700; background: var(--input); color: var(--muted); }
.une-rank.r1 { background: #ca8a04; color: #fff; }
.une-rank.r2 { background: #94a3b8; color: #fff; }
.une-rank.r3 { background: #b45309; color: #fff; }
.une-player { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.une-player strong { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.une-player small { font-size: .75rem; color: var(--muted); }
.une-avg { font-family: var(--font-title); font-size: 1.15rem; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.une-avg small { font-family: var(--font-body); font-size: .72rem; font-weight: 500; color: var(--muted); }

@media (max-width: 900px) {
  .une, .une-duo { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .une { padding: 1.1rem; }
  .une-box { padding: 1rem 1.1rem; }
  .une-top { padding: .25rem 1.1rem; }
  .une-date { display: block; margin: .2rem 0 0; }
}
</style>
