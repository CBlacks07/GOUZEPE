<template>
  <AppLayout season-label="Mon espace">
    <div class="page-wrap panel-membre-wrap">

      <!-- Hero profil -->
      <div class="profil-hero reveal">
        <div class="profil-avatar-col">
          <div class="profil-avatar" @click="activeTab === 'settings' && !uploadingPhoto && $refs.photoInput?.click()" :style="activeTab === 'settings' ? 'cursor:pointer' : ''">
            <img v-if="playerPhoto" :src="playerPhoto" alt="Avatar" class="profil-avatar-img" />
            <span v-else class="profil-avatar-letter">{{ (playerName?.[0] || linkedPlayerId?.[0] || '?').toUpperCase() }}</span>
            <div class="profil-avatar-ring" />
            <div v-if="activeTab === 'settings' || uploadingPhoto" class="profil-avatar-overlay" :class="uploadingPhoto && 'is-busy'">
              <Loader2Icon v-if="uploadingPhoto" class="w-4 h-4 animate-spin" />
              <CameraIcon v-else class="w-4 h-4" />
            </div>
          </div>
          <input ref="photoInput" type="file" accept="image/*" class="hidden" @change="uploadPhoto" />
          <button v-if="activeTab === 'settings'" class="profil-photo-btn" :disabled="uploadingPhoto" @click="$refs.photoInput?.click()">
            <CameraIcon class="w-3.5 h-3.5" /> {{ uploadingPhoto ? 'Envoi…' : 'Changer la photo' }}
          </button>
          <span v-if="activeTab === 'settings'" class="profil-photo-hint">Image, 2 Mo max.</span>
        </div>
        <div class="profil-hero-info">
          <p class="profil-hello">{{ greeting }}</p>
          <h1 class="profil-name">{{ playerName || linkedPlayerId || 'Mon espace' }}</h1>
          <p class="profil-sub">{{ userEmail }} · Membre GOUZEPE Gaming Club</p>
          <RouterLink v-if="linkedPlayerId" :to="`/joueur/${linkedPlayerId}`" class="profil-public-link">Voir mon profil public</RouterLink>
        </div>
        <div v-if="activeTab === 'stats' && statsGame === 'efoot' && seasons.length" class="profil-hero-right">
          <label for="season-select" class="setting-label">Saison</label>
          <select id="season-select" v-model="selectedSeason" @change="load" class="input w-44 text-sm">
            <option v-for="s in seasons" :key="s.id" :value="s.id">{{ seasonLabel(s) }}</option>
          </select>
        </div>
      </div>

      <!-- Onglets principaux -->
      <div class="profil-tabs reveal" role="tablist" aria-label="Mon espace">
        <button role="tab" :aria-selected="activeTab === 'stats'" :class="['profil-tab', activeTab === 'stats' && 'profil-tab--on']" @click="setTab('stats')">
          <BarChart2Icon class="w-4 h-4" /> Statistiques
        </button>
        <button role="tab" :aria-selected="activeTab === 'settings'" :class="['profil-tab', activeTab === 'settings' && 'profil-tab--on']" @click="setTab('settings')">
          <SettingsIcon class="w-4 h-4" /> Paramètres
        </button>
      </div>

      <!-- ONGLET STATS -->
      <template v-if="activeTab === 'stats'">

        <!-- Sous-onglets jeu -->
        <div class="game-tabs reveal delay-1">
          <button :class="['gt', { on: statsGame === 'efoot' }]" @click="statsGame = 'efoot'">
            <SwordsIcon class="w-3.5 h-3.5" /> eFootball
          </button>
          <button :class="['gt', { on: statsGame === 'tekken' }]" @click="statsGame = 'tekken'">
            <GamepadIcon class="w-3.5 h-3.5" /> Tekken
          </button>
        </div>

        <!-- eFootball stats -->
        <template v-if="statsGame === 'efoot'">
          <div v-if="loading" class="profil-loading reveal delay-1">
            <div class="profil-spinner" />
            <span>Chargement...</span>
          </div>

          <div v-else-if="!stats" class="profil-unlinked reveal delay-1">
            <EmptyState
              title="Compte non lié à un joueur"
              :hint="auth.isAdmin ? 'Associe ce compte à un joueur depuis la liste des joueurs pour voir tes statistiques.' : 'Ce compte n’est rattaché à aucun joueur. Contacte un administrateur pour le lier.'"
              :to="auth.isAdmin ? '/admin/joueurs' : '/'"
              :cta="auth.isAdmin ? 'Gérer les joueurs' : 'Retour au site'"
            />
          </div>

          <template v-else>
            <div class="profil-top-grid reveal delay-1">
              <div v-if="myRank" class="rank-showcase">
                <div class="rank-showcase-bg" />
                <span class="rank-label">Rang saison</span>
                <div class="rank-num">#{{ myRank.rank }}</div>
                <div class="rank-detail">
                  <span class="rank-pts">{{ myRank.points }} pts</span>
                  <span class="rank-sep">·</span>
                  <span class="rank-played">{{ myRank.played }} {{ myRank.played > 1 ? 'journées' : 'journée' }}</span>
                </div>
              </div>
              <div class="kpi-grid">
                <div v-for="kpi in kpis" :key="kpi.label" class="kpi-tile">
                  <div class="kpi-icon-wrap" :style="`background:${kpi.bg}`">
                    <component :is="kpi.icon" class="w-5 h-5" :style="`color:${kpi.accent}`" />
                  </div>
                  <div :class="['kpi-val', kpi.valClass]">{{ kpi.value }}</div>
                  <div class="kpi-label">{{ kpi.label }}</div>
                </div>
              </div>
            </div>

            <div class="profil-bottom-grid reveal delay-2">
              <div class="profil-card">
                <h3 class="profil-card-title">Statistiques</h3>
                <div class="stat-list">
                  <div v-for="row in statRows" :key="row.label" class="stat-row">
                    <span class="stat-label">{{ row.label }}</span>
                    <div class="stat-bar-wrap">
                      <div v-if="row.pct != null" class="stat-bar">
                        <div class="stat-bar-fill" :style="`width:${row.pct}%;background:${row.accent || 'var(--green)'}`" />
                      </div>
                    </div>
                    <span :class="['stat-val', row.valClass]">{{ row.value }}</span>
                  </div>
                </div>
              </div>

              <div class="profil-card">
                <h3 class="profil-card-title">Forme récente</h3>
                <div v-if="recentMatches.length" class="form-strip">
                  <span v-for="m in recentMatches.slice(0,10)" :key="m.id"
                        :class="['form-dot', m.gf > m.ga ? 'dot-w' : m.gf < m.ga ? 'dot-l' : 'dot-d']"
                        :title="`${m.gf}-${m.ga} vs ${m.opponent_name}`">
                    {{ m.gf > m.ga ? 'V' : m.gf < m.ga ? 'D' : 'N' }}
                  </span>
                </div>
                <div v-if="!recentMatches.length" class="text-gz-muted text-sm py-4">Aucun match récent.</div>
                <div v-else class="match-list">
                  <div v-for="m in recentMatches.slice(0,8)" :key="m.id" class="match-row">
                    <span class="match-date">{{ fmtDate(m.match_date) }}</span>
                    <span :class="['match-badge', m.gf > m.ga ? 'badge-w' : m.gf < m.ga ? 'badge-l' : 'badge-d']">
                      {{ m.gf > m.ga ? 'V' : m.gf < m.ga ? 'D' : 'N' }}
                    </span>
                    <span class="match-vs">vs {{ m.opponent_name }}</span>
                    <span class="match-score">{{ m.gf }} - {{ m.ga }}</span>
                    <span class="match-div">{{ m.division }}</span>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </template>

        <!-- Tekken stats -->
        <template v-if="statsGame === 'tekken'">
          <div v-if="tkLoading" class="profil-loading reveal delay-1">
            <div class="profil-spinner" />
            <span>Chargement...</span>
          </div>

          <div v-else-if="!tkLadder" class="profil-unlinked reveal delay-1">
            <EmptyState
              title="Pas encore dans le ladder Tekken"
              hint="Tu y entres automatiquement après ton premier duel ou match de tournoi Tekken."
              to="/tekken"
              cta="Découvrir le pôle Tekken"
            />
          </div>

          <template v-else>
            <div class="profil-top-grid reveal delay-1">
              <div class="rank-showcase tk-rank">
                <div class="rank-showcase-bg" />
                <span class="rank-label">ELO</span>
                <div class="rank-num">{{ tkLadder.elo }}</div>
                <div class="rank-detail">
                  <span class="rank-pts">Peak {{ tkLadder.peak_elo }}</span>
                </div>
              </div>
              <div class="kpi-grid">
                <div v-for="kpi in tkKpis" :key="kpi.label" class="kpi-tile">
                  <div class="kpi-icon-wrap" :style="`background:${kpi.bg}`">
                    <component :is="kpi.icon" class="w-5 h-5" :style="`color:${kpi.accent}`" />
                  </div>
                  <div :class="['kpi-val', kpi.valClass]">{{ kpi.value }}</div>
                  <div class="kpi-label">{{ kpi.label }}</div>
                </div>
              </div>
            </div>

            <div class="profil-bottom-grid reveal delay-2">
              <div class="profil-card">
                <h3 class="profil-card-title">Statistiques</h3>
                <div class="stat-list">
                  <div v-for="row in tkStatRows" :key="row.label" class="stat-row">
                    <span class="stat-label">{{ row.label }}</span>
                    <div class="stat-bar-wrap">
                      <div v-if="row.pct != null" class="stat-bar">
                        <div class="stat-bar-fill" :style="`width:${row.pct}%;background:${row.accent || 'var(--green)'}`" />
                      </div>
                    </div>
                    <span :class="['stat-val', row.valClass]">{{ row.value }}</span>
                  </div>
                </div>
              </div>

              <div class="profil-card">
                <h3 class="profil-card-title">Duels récents</h3>
                <div v-if="!tkDuels.length" class="text-gz-muted text-sm py-4">Aucun duel enregistré.</div>
                <div v-else class="match-list">
                  <div v-for="d in tkDuels.slice(0, 8)" :key="d.id" class="match-row">
                    <span class="match-date">{{ fmtDate(d.played_at) }}</span>
                    <span :class="['match-badge', d.winner_id === linkedPlayerId ? 'badge-w' : 'badge-l']">
                      {{ d.winner_id === linkedPlayerId ? 'V' : 'D' }}
                    </span>
                    <span class="match-vs">vs {{ d.p1_id === linkedPlayerId ? d.p2_name : d.p1_name }}</span>
                    <span class="match-score">{{ d.score_p1 }} - {{ d.score_p2 }}</span>
                    <span class="match-div tk-elo-delta" :class="tkEloDelta(d) >= 0 ? 'stat-green' : 'stat-red'">
                      {{ tkEloDelta(d) > 0 ? '+' : '' }}{{ tkEloDelta(d) }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </template>

      </template>

      <!-- ONGLET PARAMETRES -->
      <template v-if="activeTab === 'settings'">
        <div class="settings-grid reveal delay-1">

          <div class="profil-card">
            <h3 class="profil-card-title">Informations personnelles</h3>
            <div class="settings-form">
              <form class="setting-field" @submit.prevent="saveName">
                <label class="setting-label" for="set-name">Nom affiché</label>
                <div class="setting-row">
                  <input id="set-name" v-model="formName" class="input flex-1" placeholder="Ton nom" autocomplete="nickname" />
                  <button type="submit" class="btn text-sm" :disabled="savingName || !nameChanged">
                    <Loader2Icon v-if="savingName" class="w-3.5 h-3.5 animate-spin" />
                    <template v-else>Enregistrer</template>
                  </button>
                </div>
              </form>
              <form class="setting-field" @submit.prevent="saveEmail">
                <label class="setting-label" for="set-email">Email</label>
                <div class="setting-row">
                  <input id="set-email" v-model="formEmail" type="email" class="input flex-1" placeholder="ton@email.com" autocomplete="email" />
                  <button type="submit" class="btn text-sm" :disabled="savingEmail || !emailChanged">
                    <Loader2Icon v-if="savingEmail" class="w-3.5 h-3.5 animate-spin" />
                    <template v-else>Enregistrer</template>
                  </button>
                </div>
                <p class="setting-hint">Sert aussi d'identifiant de connexion.</p>
              </form>
              <div class="setting-field">
                <label class="setting-label" for="set-pid">ID joueur</label>
                <input id="set-pid" :value="linkedPlayerId || '--'" class="input" disabled style="opacity:.6" />
                <p class="setting-hint">L'identifiant joueur est géré par l'administrateur.</p>
              </div>
            </div>
          </div>

          <div class="profil-card">
            <h3 class="profil-card-title">Mot de passe</h3>
            <form class="settings-form" @submit.prevent="savePassword">
              <input type="text" class="hidden" :value="userEmail" autocomplete="username" aria-hidden="true" tabindex="-1" readonly />
              <div class="setting-field">
                <label class="setting-label" for="pwd-current">Mot de passe actuel</label>
                <input id="pwd-current" v-model="formCurrentPwd" type="password" class="input" autocomplete="current-password" />
              </div>
              <div class="setting-field">
                <label class="setting-label" for="pwd-new">Nouveau mot de passe</label>
                <input id="pwd-new" v-model="formNewPwd" type="password" class="input" placeholder="6 caractères minimum" autocomplete="new-password" />
                <p v-if="formNewPwd && formNewPwd.length < 6" class="setting-hint setting-hint--warn">Encore {{ 6 - formNewPwd.length }} caractère(s).</p>
              </div>
              <div class="setting-field">
                <label class="setting-label" for="pwd-confirm">Confirmer le nouveau mot de passe</label>
                <input id="pwd-confirm" v-model="formConfirmPwd" type="password" class="input" autocomplete="new-password" />
                <p v-if="formConfirmPwd && formConfirmPwd !== formNewPwd" class="setting-hint setting-hint--warn">Les deux mots de passe ne correspondent pas.</p>
              </div>
              <button type="submit" class="btn-primary text-sm w-fit" :disabled="savingPwd || !pwdReady">
                <Loader2Icon v-if="savingPwd" class="w-3.5 h-3.5 animate-spin" />
                <template v-else>Changer le mot de passe</template>
              </button>
            </form>
          </div>

          <div class="profil-card">
            <h3 class="profil-card-title">Apparence</h3>
            <div class="settings-form">
              <div class="setting-field">
                <label class="setting-label">Thème</label>
                <div class="theme-toggle-row">
                  <button @click="theme.set('light')" :class="['theme-btn', theme.mode === 'light' && 'theme-btn--on']">
                    <SunIcon class="w-4 h-4" /> Clair
                  </button>
                  <button @click="theme.set('dark')" :class="['theme-btn', theme.mode === 'dark' && 'theme-btn--on']">
                    <MoonIcon class="w-4 h-4" /> Sombre
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup>
import EmptyState from '@/components/ui/EmptyState.vue'
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import { useAPI, mediaUrl, resolveBaseURL } from '@/composables/useAPI'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'
import { useToast } from '@/composables/useToast'
import {
  SwordsIcon, TrophyIcon, MinusIcon, XIcon, TargetIcon, ShieldIcon,
  BarChart2Icon, SettingsIcon, CameraIcon, Loader2Icon, SunIcon, MoonIcon,
  GamepadIcon, ZapIcon, FlameIcon
} from 'lucide-vue-next'

const api = useAPI()
const auth = useAuthStore()
const theme = useThemeStore()
const { success, error: toastError } = useToast()

const route = useRoute()
const router = useRouter()

// Onglet dans l'URL (?onglet=parametres) : lien direct, retour arrière et rechargement conservent l'onglet
const activeTab = computed(() => (route.query.onglet === 'parametres' ? 'settings' : 'stats'))
function setTab(tab) {
  const query = { ...route.query }
  if (tab === 'settings') query.onglet = 'parametres'
  else delete query.onglet
  router.replace({ query })
}

// Le jeu principal du membre s'affiche en premier
const statsGame = ref(auth.mainGame === 'tekken' ? 'tekken' : 'efoot')

const greeting = (() => {
  const h = new Date().getHours()
  return h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour'
})()

// Certains noms de saison ont été saisis entre guillemets
function seasonLabel(s) {
  return String(s?.name || '').trim().replace(/^["'«\s]+|["'»\s]+$/g, '') || `Saison ${s?.id}`
}

const uploadingPhoto = ref(false)
const seasons = ref([])
const selectedSeason = ref(null)
const loading = ref(false)
const stats = ref(null)
const recentMatches = ref([])
const myRank = ref(null)
const linkedPlayerId = ref('')
const playerName = ref('')
const playerPhoto = ref('')
const userEmail = ref('')

const tkLoading = ref(false)
const tkLadder = ref(null)
const tkDuels = ref([])

const formName = ref('')
const formEmail = ref('')
const formCurrentPwd = ref('')
const formNewPwd = ref('')
const formConfirmPwd = ref('')
const savingName = ref(false)
const savingEmail = ref(false)
const savingPwd = ref(false)

const nameChanged = computed(() => formName.value.trim() !== '' && formName.value.trim() !== playerName.value)
const emailChanged = computed(() => formEmail.value.trim() !== '' && formEmail.value.trim().toLowerCase() !== userEmail.value)
const pwdReady = computed(() => !!formCurrentPwd.value && formNewPwd.value.length >= 6 && formNewPwd.value === formConfirmPwd.value)

onMounted(async () => {
  try {
    const { data } = await api.get('/seasons')
    seasons.value = data.seasons || []
    if (seasons.value.length) selectedSeason.value = seasons.value[0].id
    await ensureLinkedPlayerId()
    if (statsGame.value === 'tekken') loadTekken()
    await load()
  } catch (_) {}
})

watch(statsGame, (g) => {
  if (g === 'tekken' && !tkLadder.value && !tkLoading.value) loadTekken()
})

async function ensureLinkedPlayerId() {
  if (linkedPlayerId.value) return linkedPlayerId.value
  try {
    const { data } = await api.get('/me/player')
    const p = data?.player
    linkedPlayerId.value = String(p?.player_id || '').trim()
    playerName.value = p?.name || ''
    playerPhoto.value = p?.profile_pic_url ? mediaUrl(p.profile_pic_url) : ''
    formName.value = p?.name || ''
  } catch (_) {
    linkedPlayerId.value = ''
  }
  try {
    const { data: meData } = await api.get('/auth/me')
    userEmail.value = meData?.user?.email || ''
    formEmail.value = userEmail.value
  } catch (_) {}
  return linkedPlayerId.value
}

async function load() {
  if (!selectedSeason.value) return
  loading.value = true
  stats.value = null
  myRank.value = null
  recentMatches.value = []
  try {
    const pid = await ensureLinkedPlayerId()
    if (!pid) { loading.value = false; return }

    const [statsRes, matchRes, standingsRes] = await Promise.all([
      api.get('/me/stats', { params: { season: selectedSeason.value } }),
      api.get('/me/matches', { params: { season: selectedSeason.value } }),
      api.get('/standings', { params: { season: selectedSeason.value } }),
    ])

    const matchRows = Array.isArray(matchRes?.data?.matches) ? matchRes.data.matches : []
    const legs = mapMatchRowsToLegs(matchRows)
    recentMatches.value = legs.slice(0, 10)
    stats.value = buildStatsSummary(statsRes?.data || {}, legs)

    const rows = standingsRes?.data?.standings || []
    const idx = rows.findIndex((r) => String(r.id || r.player_id || '') === pid)
    if (idx !== -1) {
      const row = rows[idx]
      myRank.value = {
        rank: idx + 1,
        points: Number(row.total ?? row.points ?? 0) || 0,
        played: Number(row.participations ?? row.games ?? 0) || 0,
      }
    }
  } catch (_) {
    stats.value = null
  }
  loading.value = false
}

async function loadTekken() {
  const pid = linkedPlayerId.value
  if (!pid) return
  tkLoading.value = true
  try {
    const base = resolveBaseURL()
    const r = await fetch(base + '/tekken/player/' + encodeURIComponent(pid) + '/stats', {
      headers: { Accept: 'application/json' },
    })
    if (r.ok) {
      const d = await r.json()
      tkLadder.value = d.ladder || null
      tkDuels.value = d.recent_duels || []
    }
  } catch (_) {}
  tkLoading.value = false
}

function mapMatchRowsToLegs(rows) {
  const out = []
  for (const r of rows || []) {
    const date = String(r?.date || '')
    const division = String(r?.division || '-').toUpperCase()
    const opponent = String(r?.opponent_name || r?.opponent || '-').trim() || '-'
    const addLeg = (legName, leg) => {
      const gf = Number(leg?.gf)
      const ga = Number(leg?.ga)
      if (!Number.isFinite(gf) || !Number.isFinite(ga)) return
      out.push({ id: `${date}-${division}-${opponent}-${legName}`, match_date: date, division, leg: legName, opponent_name: opponent, gf, ga })
    }
    addLeg('Aller', r?.aller)
    addLeg('Retour', r?.retour)
  }
  return out.sort((a, b) => new Date(b.match_date).getTime() - new Date(a.match_date).getTime())
}

function buildStatsSummary(rawStats, legs) {
  let wins = 0, draws = 0, losses = 0, pointsByLegs = 0, gfByLegs = 0, gaByLegs = 0
  for (const m of legs) {
    gfByLegs += m.gf; gaByLegs += m.ga
    if (m.gf > m.ga) { wins++; pointsByLegs += 3 }
    else if (m.gf < m.ga) losses++
    else { draws++; pointsByLegs++ }
  }
  const played = Number(rawStats?.played_legs)
  const goalsFor = Number(rawStats?.goals_for)
  const goalsAgainst = Number(rawStats?.goals_against)
  const seasonPoints = Number(rawStats?.season_points)
  return {
    played: Number.isFinite(played) ? played : legs.length,
    wins, draws, losses,
    goals_for: Number.isFinite(goalsFor) ? goalsFor : gfByLegs,
    goals_against: Number.isFinite(goalsAgainst) ? goalsAgainst : gaByLegs,
    points: Number.isFinite(seasonPoints) ? seasonPoints : pointsByLegs,
  }
}

const kpis = computed(() => {
  if (!stats.value) return []
  const s = stats.value
  return [
    { label: 'Matchs joués', value: s.played ?? 0, icon: SwordsIcon, bg: 'rgba(95,141,255,.12)', accent: '#5f8dff', valClass: 'text-gz-text' },
    { label: 'Victoires',    value: s.wins ?? 0,   icon: TrophyIcon,  bg: 'rgba(34,197,94,.12)', accent: '#22c55e', valClass: 'kpi-green' },
    { label: 'Nuls',         value: s.draws ?? 0,  icon: MinusIcon,   bg: 'rgba(148,163,184,.1)', accent: 'var(--muted)', valClass: 'text-gz-muted' },
    { label: 'Défaites',      value: s.losses ?? 0, icon: XIcon,       bg: 'rgba(212,60,73,.1)',   accent: '#d43c49', valClass: 'kpi-red' },
    { label: 'Buts marqués',  value: s.goals_for ?? 0, icon: TargetIcon, bg: 'rgba(251,191,36,.1)', accent: '#fbbf24', valClass: 'kpi-amber' },
    { label: 'Buts encaissés', value: s.goals_against ?? 0, icon: ShieldIcon, bg: 'rgba(148,163,184,.08)', accent: 'var(--muted)', valClass: 'text-gz-muted' },
  ]
})

const tkKpis = computed(() => {
  if (!tkLadder.value) return []
  const l = tkLadder.value
  const total = (l.wins || 0) + (l.losses || 0)
  const wr = total ? Math.round((l.wins / total) * 100) : 0
  return [
    { label: 'Duels joués',  value: total,          icon: SwordsIcon,  bg: 'rgba(95,141,255,.12)', accent: '#5f8dff', valClass: 'text-gz-text' },
    { label: 'Victoires',    value: l.wins || 0,    icon: TrophyIcon,  bg: 'rgba(34,197,94,.12)', accent: '#22c55e', valClass: 'kpi-green' },
    { label: 'Défaites',      value: l.losses || 0,  icon: XIcon,       bg: 'rgba(212,60,73,.1)',   accent: '#d43c49', valClass: 'kpi-red' },
    { label: 'Win rate',     value: wr + '%',        icon: TargetIcon,  bg: 'rgba(251,191,36,.1)', accent: '#fbbf24', valClass: 'kpi-amber' },
    { label: 'Série',        value: l.streak > 0 ? 'W' + l.streak : l.streak < 0 ? 'L' + Math.abs(l.streak) : '--', icon: FlameIcon, bg: l.streak > 0 ? 'rgba(34,197,94,.12)' : 'rgba(212,60,73,.1)', accent: l.streak > 0 ? '#22c55e' : l.streak < 0 ? '#d43c49' : 'var(--muted)', valClass: l.streak > 0 ? 'kpi-green' : l.streak < 0 ? 'kpi-red' : 'text-gz-muted' },
    { label: 'Meilleure série', value: l.best_streak || 0, icon: ZapIcon, bg: 'rgba(251,191,36,.1)', accent: '#fbbf24', valClass: 'kpi-amber' },
  ]
})

const statRows = computed(() => {
  if (!stats.value) return []
  const s = stats.value
  const total = (s.wins ?? 0) + (s.draws ?? 0) + (s.losses ?? 0) || 1
  const avgFor = s.played ? ((s.goals_for || 0) / s.played).toFixed(2) : '0'
  const avgAga = s.played ? ((s.goals_against || 0) / s.played).toFixed(2) : '0'
  const winRate = Math.round(((s.wins ?? 0) / total) * 100)
  return [
    { label: 'Win rate',        value: winRate + '%',    pct: winRate,                               accent: '#22c55e', valClass: 'stat-green' },
    { label: 'Points saison',   value: s.points ?? 0,   pct: Math.min(100, (s.points ?? 0) / 2),   accent: '#22c55e', valClass: 'stat-green' },
    { label: 'Moy. buts +',     value: avgFor,           pct: Math.min(100, parseFloat(avgFor)*14),  accent: '#fbbf24' },
    { label: 'Moy. buts -',     value: avgAga,           pct: Math.min(100, parseFloat(avgAga)*14),  accent: '#d43c49' },
    { label: 'Diff. de buts',   value: (s.goals_for ?? 0) - (s.goals_against ?? 0), pct: null, valClass: (s.goals_for ?? 0) >= (s.goals_against ?? 0) ? 'stat-green' : 'stat-red' },
  ]
})

const tkStatRows = computed(() => {
  if (!tkLadder.value) return []
  const l = tkLadder.value
  const total = (l.wins || 0) + (l.losses || 0) || 1
  const wr = Math.round(((l.wins || 0) / total) * 100)
  return [
    { label: 'Win rate',     value: wr + '%',            pct: wr,                                     accent: '#22c55e', valClass: 'stat-green' },
    { label: 'ELO actuel',   value: l.elo || 1000,       pct: Math.min(100, ((l.elo || 1000) - 800) / 6), accent: '#5f8dff', valClass: '' },
    { label: 'Peak ELO',     value: l.peak_elo || 1000,  pct: Math.min(100, ((l.peak_elo || 1000) - 800) / 6), accent: '#fbbf24', valClass: 'stat-amber' },
    { label: 'Diff. V/D',    value: (l.wins || 0) - (l.losses || 0), pct: null, valClass: (l.wins || 0) >= (l.losses || 0) ? 'stat-green' : 'stat-red' },
  ]
})

function tkEloDelta(d) {
  const pid = linkedPlayerId.value
  if (pid === d.p1_id) return (d.elo_p1_after || 0) - (d.elo_p1_before || 0)
  return (d.elo_p2_after || 0) - (d.elo_p2_before || 0)
}

function fmtDate(s) {
  if (!s) return '-'
  return new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

async function saveName() {
  if (!formName.value.trim() || formName.value.trim().length < 2) return toastError('Nom trop court (2 caractères min.)')
  savingName.value = true
  try {
    const { data } = await api.put('/me/name', { name: formName.value.trim() })
    playerName.value = data.player?.name || formName.value.trim()
    formName.value = playerName.value
    success('Nom mis à jour')
  } catch (e) { toastError(e?.response?.data?.error || 'Impossible d’enregistrer le nom. Réessaie.') }
  savingName.value = false
}

async function saveEmail() {
  if (!formEmail.value.trim() || !formEmail.value.includes('@')) return toastError('Email invalide')
  savingEmail.value = true
  try {
    await api.put('/me/email', { email: formEmail.value.trim() })
    userEmail.value = formEmail.value.trim().toLowerCase()
    formEmail.value = userEmail.value
    success('Email mis à jour')
  } catch (e) { toastError(e?.response?.data?.error || 'Impossible d’enregistrer l’email. Réessaie.') }
  savingEmail.value = false
}

async function savePassword() {
  if (!formNewPwd.value || formNewPwd.value.length < 6) return toastError('Mot de passe trop court (6 min.)')
  if (formNewPwd.value !== formConfirmPwd.value) return toastError('Les mots de passe ne correspondent pas')
  if (!formCurrentPwd.value) return toastError('Saisissez votre mot de passe actuel')
  savingPwd.value = true
  try {
    await api.put('/me/password', { currentPassword: formCurrentPwd.value, newPassword: formNewPwd.value })
    formCurrentPwd.value = ''; formNewPwd.value = ''; formConfirmPwd.value = ''
    success('Mot de passe modifié')
  } catch (e) { toastError(e?.response?.data?.error || 'Impossible de changer le mot de passe. Réessaie.') }
  savingPwd.value = false
}

async function uploadPhoto(e) {
  const input = e.target
  const file = input?.files?.[0]
  if (!file) return
  // Même limite que l'API : on prévient avant l'envoi plutôt qu'après
  if (!file.type.startsWith('image/')) { input.value = ''; return toastError('Choisis un fichier image (JPG, PNG…).') }
  if (file.size > 2 * 1024 * 1024) { input.value = ''; return toastError('Image trop lourde : 2 Mo maximum.') }
  const form = new FormData()
  form.append('photo', file)
  uploadingPhoto.value = true
  try {
    const { data } = await api.post('/me/photo', form)
    playerPhoto.value = data.player?.profile_pic_url ? mediaUrl(data.player.profile_pic_url) : ''
    success('Photo mise à jour')
  } catch (err) {
    toastError(err?.response?.data?.error || 'Envoi de la photo impossible. Réessaie.')
  } finally {
    uploadingPhoto.value = false
    input.value = ''  // permet de renvoyer le même fichier
  }
}
</script>

<style scoped>
.panel-membre-wrap { display: flex; flex-direction: column; gap: 1.25rem; }

/* Hero profil */
.profil-hero {
  display: flex; align-items: center; gap: 1.25rem; flex-wrap: wrap;
  background: color-mix(in srgb, var(--panel) 85%, transparent);
  border: 1px solid rgba(148,163,184,.14); border-radius: 20px; padding: 1.5rem 1.75rem;
}
.profil-avatar {
  position: relative; flex-shrink: 0;
  width: 64px; height: 64px; border-radius: 18px;
  background: linear-gradient(135deg, rgba(34,197,94,.25), rgba(95,141,255,.2));
  display: flex; align-items: center; justify-content: center;
}
.profil-avatar-letter { font-size: 1.6rem; font-weight: 900; color: #22c55e; }
.profil-avatar-ring {
  position: absolute; inset: -3px; border-radius: 21px;
  border: 2px solid rgba(34,197,94,.35);
  animation: ringPulse 3s ease-in-out infinite;
}
@keyframes ringPulse { 0%,100%{opacity:.5;transform:scale(1)} 50%{opacity:1;transform:scale(1.03)} }
.profil-hero-info { flex: 1; }
.profil-name { font-size: 1.3rem; font-weight: 800; font-family: var(--font-title); line-height: 1.1; }
.profil-sub { font-size: 0.78rem; color: var(--muted); margin-top: 2px; }
.profil-hero-right { margin-left: auto; display: flex; flex-direction: column; gap: .3rem; }
.profil-hello { font-size: .8rem; color: var(--muted); margin: 0 0 2px; }
.profil-photo-hint { font-size: .7rem; color: var(--muted); }
.profil-avatar-overlay.is-busy { opacity: 1; }
.setting-hint--warn { color: var(--yellow, #eab308); }

.profil-loading { display: flex; align-items: center; gap: .75rem; color: var(--muted); font-size: .88rem; padding: 2rem; }
.profil-spinner { width: 24px; height: 24px; border: 2px solid rgba(34,197,94,.2); border-top-color: #22c55e; border-radius: 50%; animation: spin .6s linear infinite; }
@keyframes spin { to{transform:rotate(360deg)} }
.profil-unlinked { padding: 2.5rem; text-align: center; }

/* Onglets principaux */
.profil-tabs { display: flex; gap: .5rem; margin-bottom: .25rem; }
.profil-tab {
  display: flex; align-items: center; gap: .4rem;
  padding: .5rem 1rem; border-radius: 10px;
  font-size: .82rem; font-weight: 600;
  background: transparent; border: 1px solid var(--border); color: var(--muted);
  cursor: pointer; transition: all .15s;
}
.profil-tab:hover { color: var(--text); border-color: rgba(148,163,184,.3); }
.profil-tab--on {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  border-color: var(--accent); color: var(--accent);
}

/* Sous-onglets jeu */
.game-tabs {
  display: inline-flex; gap: .35rem; padding: 4px;
  border: 1px solid var(--border); border-radius: 999px; background: var(--card);
}
.gt {
  display: flex; align-items: center; gap: .35rem;
  padding: .4rem 1rem; border: none; background: transparent;
  color: var(--muted); font-family: var(--font-title); font-weight: 700;
  letter-spacing: .03em; text-transform: uppercase; font-size: .78rem;
  border-radius: 999px; cursor: pointer; transition: all .18s;
}
.gt.on { background: var(--accent); color: #fff; box-shadow: 0 3px 12px rgba(var(--accent-rgb), .35); }

/* Rank + KPIs */
.profil-top-grid { display: grid; grid-template-columns: 200px 1fr; gap: 1.25rem; align-items: start; }
@media(max-width:768px) { .profil-top-grid { grid-template-columns: 1fr; } }

.rank-showcase {
  position: relative; overflow: hidden;
  background: linear-gradient(135deg, rgba(34,197,94,.12), rgba(34,197,94,.04));
  border: 1px solid rgba(34,197,94,.25); border-radius: 18px;
  padding: 1.5rem; text-align: center; min-height: 160px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .35rem;
}
.tk-rank {
  background: linear-gradient(135deg, rgba(95,141,255,.12), rgba(95,141,255,.04));
  border-color: rgba(95,141,255,.25);
}
.tk-rank .rank-label { color: rgba(95,141,255,.7); }
.tk-rank .rank-num { color: #5f8dff; }
.rank-showcase-bg {
  position: absolute; inset: 0; border-radius: 50%;
  background: radial-gradient(circle, rgba(34,197,94,.08) 0%, transparent 70%);
  pointer-events: none;
}
.rank-label { font-size: .65rem; font-weight: 800; text-transform: uppercase; letter-spacing: .1em; color: rgba(34,197,94,.7); }
.rank-num { font-size: 3rem; font-weight: 900; color: #22c55e; line-height: 1; font-family: var(--font-title); }
.rank-detail { display: flex; flex-wrap: wrap; justify-content: center; gap: .15rem .4rem; align-items: center; font-size: .78rem; color: var(--muted); white-space: nowrap; }
.rank-pts { font-weight: 700; color: var(--text); }
.rank-sep { color: var(--muted); }

.kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: .75rem; }
@media(max-width:480px) { .kpi-grid { grid-template-columns: repeat(2,1fr); } }
.kpi-tile {
  background: color-mix(in srgb, var(--card) 90%, transparent);
  border: 1px solid rgba(148,163,184,.12); border-radius: 14px;
  padding: .9rem; display: flex; flex-direction: column; gap: .3rem;
  transition: border-color .2s, transform .2s;
}
.kpi-tile:hover { border-color: rgba(148,163,184,.25); transform: translateY(-1px); }
.kpi-icon-wrap { width: 32px; height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center; margin-bottom: .1rem; }
.kpi-val { font-size: 1.5rem; font-weight: 900; line-height: 1; }
.kpi-label { font-size: .65rem; color: var(--muted); text-transform: uppercase; letter-spacing: .07em; font-weight: 600; }
.kpi-green { color: #22c55e; }
.kpi-red { color: #d43c49; }
.kpi-amber { color: #fbbf24; }

/* Bottom grid */
.profil-public-link { display: inline-block; margin-top: .35rem; font-size: .8rem; font-weight: 600; color: var(--accent-l); text-decoration: none; }
.profil-public-link:hover { text-decoration: underline; }
.profil-bottom-grid { align-items: start; display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem; }
.profil-card {
  background: color-mix(in srgb, var(--card) 90%, transparent);
  border: 1px solid rgba(148,163,184,.12); border-radius: 18px; padding: 1.25rem 1.5rem;
}
.profil-card-title { font-size: .8rem; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); margin-bottom: 1rem; }

/* Stats barres */
.stat-list { display: flex; flex-direction: column; gap: .7rem; }
.stat-row { display: grid; grid-template-columns: 110px 1fr 60px; align-items: center; gap: .6rem; }
.stat-label { font-size: .78rem; color: var(--muted); }
.stat-bar-wrap { flex: 1; }
.stat-bar { height: 5px; background: rgba(148,163,184,.12); border-radius: 99px; overflow: hidden; }
.stat-bar-fill { height: 100%; border-radius: 99px; transition: width .6s ease; }
.stat-val { font-size: .88rem; font-weight: 700; text-align: right; }
.stat-green { color: #22c55e; }
.stat-red { color: #d43c49; }
.stat-amber { color: #fbbf24; }

/* Forme récente */
.form-strip { display: flex; gap: .3rem; flex-wrap: wrap; margin-bottom: .85rem; }
.form-dot {
  width: 26px; height: 26px; border-radius: 7px;
  font-size: .68rem; font-weight: 800; display: flex; align-items: center; justify-content: center; cursor: default;
}
.dot-w { background: rgba(34,197,94,.15); color: #22c55e; }
.dot-d { background: rgba(148,163,184,.12); color: var(--muted); }
.dot-l { background: rgba(212,60,73,.12); color: #d43c49; }

.match-list { display: flex; flex-direction: column; gap: .35rem; }
.match-row {
  display: grid; grid-template-columns: 70px 22px 1fr 60px 28px;
  align-items: center; gap: .5rem;
  padding: .4rem .5rem; border-radius: 8px;
  background: rgba(148,163,184,.04);
  font-size: .78rem; transition: background .12s;
}
.match-row:hover { background: rgba(148,163,184,.08); }
.match-date { color: var(--muted); font-size: .72rem; }
.match-badge { width: 20px; height: 20px; border-radius: 5px; font-size: .65rem; font-weight: 800; display: flex; align-items: center; justify-content: center; }
.badge-w { background: rgba(34,197,94,.15); color: #22c55e; }
.badge-d { background: rgba(148,163,184,.12); color: var(--muted); }
.badge-l { background: rgba(212,60,73,.12); color: #d43c49; }
.match-vs { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.match-score { font-weight: 800; text-align: center; font-variant-numeric: tabular-nums; }
.match-div { font-size: .65rem; color: var(--muted); text-align: right; }
.tk-elo-delta { font-size: .72rem; font-weight: 700; }

/* Avatar photo */
.profil-avatar-img { width: 64px; height: 64px; border-radius: 18px; object-fit: cover; }
.profil-avatar-overlay {
  position: absolute; inset: 0; border-radius: 18px;
  background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center;
  color: #fff; opacity: 0; transition: opacity .15s;
}
.profil-avatar:hover .profil-avatar-overlay { opacity: 1; }
.profil-avatar-col { display: flex; flex-direction: column; align-items: center; gap: .4rem; flex-shrink: 0; }
.profil-photo-btn {
  display: flex; align-items: center; gap: .3rem;
  font-size: .68rem; font-weight: 600; color: var(--accent);
  background: none; border: none; cursor: pointer; padding: 0; white-space: nowrap;
}
.profil-photo-btn:hover { text-decoration: underline; }

/* Parametres */
.settings-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.25rem; }
.settings-form { display: flex; flex-direction: column; gap: 1rem; }
.setting-field { display: flex; flex-direction: column; gap: .3rem; }
.setting-label { font-size: .75rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; }
.setting-row { display: flex; gap: .5rem; align-items: center; }
.setting-hint { font-size: .7rem; color: var(--muted); }

.theme-toggle-row { display: flex; gap: .5rem; }
.theme-btn {
  display: flex; align-items: center; gap: .4rem;
  padding: .5rem 1rem; border-radius: 10px;
  font-size: .82rem; font-weight: 600;
  background: transparent; border: 1px solid var(--border); color: var(--muted);
  cursor: pointer; transition: all .15s;
}
.theme-btn:hover { border-color: rgba(148,163,184,.3); color: var(--text); }
.theme-btn--on {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  border-color: var(--accent); color: var(--accent);
}


@media (max-width: 640px) {
  .match-row { grid-template-columns: 60px 22px 1fr 50px 28px; }
}
</style>
