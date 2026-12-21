<template>
  <AppLayout season-label="Mon espace">
    <div class="page-wrap">
      <div class="me gz-stack">

        <!-- Qui je suis : photo, nom, identifiant, rang -->
        <section class="me-hero reveal">
          <div class="me-avatar-col">
            <button
              type="button"
              class="me-avatar"
              :class="{ editable: activeTab === 'settings' }"
              :disabled="activeTab !== 'settings' || uploadingPhoto"
              :aria-label="activeTab === 'settings' ? 'Changer la photo' : 'Photo de profil'"
              @click="$refs.photoInput?.click()"
            >
              <img v-if="playerPhoto" :src="playerPhoto" alt="" />
              <span v-else class="me-avatar-letter">{{ (playerName?.[0] || linkedPlayerId?.[0] || '?').toUpperCase() }}</span>
              <span v-if="activeTab === 'settings' || uploadingPhoto" class="me-avatar-overlay" :class="{ busy: uploadingPhoto }">
                <Loader2Icon v-if="uploadingPhoto" class="w-5 h-5 animate-spin" />
                <CameraIcon v-else class="w-5 h-5" />
              </span>
            </button>
            <input ref="photoInput" type="file" accept="image/*" class="hidden" @change="uploadPhoto" />
          </div>

          <div class="me-id">
            <p class="me-hello">{{ greeting }},</p>
            <h1 class="me-name">{{ playerName || linkedPlayerId || 'Mon espace' }}</h1>
            <div class="me-chips">
              <span v-if="linkedPlayerId" class="gz-chip gz-chip-mono">{{ linkedPlayerId }}</span>
              <span class="gz-chip gz-chip-accent">{{ statsGame === 'tekken' ? 'Tekken' : 'eFootball' }}<template v-if="statsGame === 'efoot' && myDivision"> · {{ myDivision }}</template></span>
              <RouterLink v-if="linkedPlayerId" :to="`/joueur/${linkedPlayerId}`" class="gz-section-link me-public">Voir mon profil public</RouterLink>
            </div>
          </div>

          <div v-if="statsGame === 'efoot' && myRank" class="me-rank">
            <div class="me-rank-text">
              <p class="gz-eyebrow">Rang · {{ currentSeasonLabel }}</p>
              <p class="num me-rank-detail"><strong>{{ myRank.points }} pts</strong> · {{ myRank.played }} {{ myRank.played > 1 ? 'journées' : 'journée' }}</p>
            </div>
            <p class="me-rank-num num">#{{ myRank.rank }}</p>
          </div>
          <div v-else-if="statsGame === 'tekken' && tkLadder" class="me-rank">
            <div class="me-rank-text">
              <p class="gz-eyebrow">ELO Tekken</p>
              <p class="num me-rank-detail">Meilleur : <strong>{{ tkLadder.peak_elo }}</strong></p>
            </div>
            <p class="me-rank-num num tk">{{ tkLadder.elo }}</p>
          </div>
        </section>

        <!-- Onglets de la page, jeu et saison sur la même ligne -->
        <div class="me-bar">
          <div class="gz-seg" role="tablist" aria-label="Mon espace">
            <button role="tab" :aria-selected="activeTab === 'stats'" @click="setTab('stats')"><BarChart2Icon class="w-4 h-4" /> Statistiques</button>
            <button role="tab" :aria-selected="activeTab === 'settings'" @click="setTab('settings')"><SettingsIcon class="w-4 h-4" /> Paramètres</button>
          </div>
          <div v-if="activeTab === 'stats'" class="me-bar-right">
            <div class="gz-seg gz-seg-soft" role="group" aria-label="Jeu">
              <button :class="{ on: statsGame === 'efoot' }" :aria-pressed="statsGame === 'efoot'" @click="statsGame = 'efoot'">eFootball</button>
              <button :class="{ on: statsGame === 'tekken' }" :aria-pressed="statsGame === 'tekken'" @click="statsGame = 'tekken'">Tekken</button>
            </div>
            <template v-if="statsGame === 'efoot' && seasons.length">
              <label for="season-select" class="sr-only">Saison</label>
              <select id="season-select" v-model="selectedSeason" class="input me-season" @change="load">
                <option v-for="s in seasons" :key="s.id" :value="s.id">Saison {{ seasonLabel(s) }}</option>
              </select>
            </template>
          </div>
        </div>

        <!-- ===================== STATISTIQUES ===================== -->
        <template v-if="activeTab === 'stats'">

          <!-- Ce qui arrive -->
          <section v-if="upcoming.length" class="gz-grid-2" aria-label="En ce moment">
            <RouterLink v-for="u in upcoming" :key="u.key" :to="u.to" :class="u.primary ? 'gz-highlight' : 'gz-highlight me-soft'">
              <div class="me-up-body">
                <p class="gz-eyebrow">{{ u.label }}</p>
                <p class="gz-highlight-title">{{ u.title }}</p>
                <p class="gz-highlight-sub">{{ u.sub }}</p>
              </div>
              <span :class="u.primary ? 'btn-primary' : 'btn'">{{ u.cta }}</span>
            </RouterLink>
          </section>

          <!-- eFootball -->
          <template v-if="statsGame === 'efoot'">
            <div v-if="loading" class="gz-grid" aria-busy="true">
              <div v-for="n in 4" :key="n" class="gz-stat me-skel"></div>
            </div>

            <EmptyState
              v-else-if="!stats"
              title="Compte non lié à un joueur"
              :hint="auth.isAdmin ? 'Associe ce compte à un joueur depuis la liste des joueurs pour voir tes statistiques.' : 'Ce compte n’est rattaché à aucun joueur. Demande à un administrateur de le lier.'"
              :to="auth.isAdmin ? '/admin/joueurs' : '/'"
              :cta="auth.isAdmin ? 'Gérer les joueurs' : 'Retour au site'"
            />

            <template v-else>
              <section class="gz-section" aria-labelledby="h-saison">
                <div class="gz-section-head">
                  <h2 id="h-saison" class="gz-section-title">Ta saison</h2>
                  <RouterLink to="/classement" class="gz-section-link">Classement complet</RouterLink>
                </div>
                <div class="gz-grid">
                  <div class="gz-stat">
                    <p class="gz-stat-label">Matchs joués</p>
                    <p class="gz-stat-value">{{ stats.played }}</p>
                    <p class="gz-stat-sub">{{ myRank ? `sur ${myRank.played} ${myRank.played > 1 ? 'journées' : 'journée'}` : 'cette saison' }}</p>
                  </div>
                  <div class="gz-stat">
                    <p class="gz-stat-label">Bilan</p>
                    <p class="gz-stat-value me-bilan"><span class="gz-pos">{{ stats.wins }} V</span> · {{ stats.draws }} N · <span class="gz-neg">{{ stats.losses }} D</span></p>
                    <div class="gz-split" role="img" :aria-label="`${pct.w} % de victoires, ${pct.d} % de nuls, ${pct.l} % de défaites`">
                      <span :style="{ flex: stats.wins }"></span><span :style="{ flex: stats.draws }"></span><span :style="{ flex: stats.losses }"></span>
                    </div>
                    <p class="gz-stat-sub me-split-sub">{{ pct.w }} % de victoires</p>
                  </div>
                  <div class="gz-stat">
                    <p class="gz-stat-label">Buts marqués / encaissés</p>
                    <p class="gz-stat-value">{{ stats.goals_for }} <small>/ {{ stats.goals_against }}</small></p>
                    <p :class="['gz-stat-sub', goalDiff >= 0 ? 'gz-pos' : 'gz-neg']">{{ goalDiff > 0 ? '+' : '' }}{{ goalDiff }} de différence</p>
                  </div>
                  <div class="gz-stat">
                    <p class="gz-stat-label">Moyenne par match</p>
                    <p class="gz-stat-value">{{ fmtAvg(avgFor) }} <small>/ {{ fmtAvg(avgAgainst) }}</small></p>
                    <p class="gz-stat-sub">buts marqués / encaissés</p>
                  </div>
                </div>
              </section>

              <section class="gz-section" aria-labelledby="h-matchs">
                <div class="gz-section-head">
                  <h2 id="h-matchs" class="gz-section-title">Derniers matchs</h2>
                  <div v-if="recentMatches.length" class="me-form" role="img" :aria-label="formLabel">
                    <span class="me-form-label" aria-hidden="true">Forme</span>
                    <span v-for="m in recentMatches.slice(0, 10)" :key="m.id" :class="['gz-res', resClass(m)]" aria-hidden="true">{{ resLetter(m) }}</span>
                  </div>
                </div>
                <div class="gz-panel">
                  <p v-if="!recentMatches.length" class="me-empty">Aucun match joué sur cette saison.</p>
                  <div v-else class="table-shell">
                    <table class="data-table me-table">
                      <thead>
                        <tr>
                          <th>Date</th><th>Adversaire</th><th class="col-opt">Manche</th><th class="col-opt">Div.</th><th class="text-center">Score</th><th class="text-right">Résultat</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="m in recentMatches.slice(0, 8)" :key="m.id">
                          <td class="num me-muted">{{ fmtDate(m.match_date) }}</td>
                          <td class="me-strong">{{ m.opponent_name }}</td>
                          <td class="col-opt me-muted">{{ m.leg }}</td>
                          <td class="col-opt me-muted">{{ m.division }}</td>
                          <td class="num text-center me-strong">{{ m.gf }} - {{ m.ga }}</td>
                          <td class="text-right"><span :class="['gz-res', resClass(m)]">{{ resWord(m) }}</span></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <RouterLink v-if="recentMatches.length" :to="lastDay ? { path: '/journees', query: { day: lastDay } } : '/journees'" class="gz-panel-foot">Voir les journées</RouterLink>
                </div>
              </section>
            </template>
          </template>

          <!-- Tekken -->
          <template v-if="statsGame === 'tekken'">
            <div v-if="tkLoading" class="gz-grid" aria-busy="true">
              <div v-for="n in 4" :key="n" class="gz-stat me-skel"></div>
            </div>

            <EmptyState
              v-else-if="!tkLadder"
              title="Pas encore dans le ladder Tekken"
              hint="Tu y entres automatiquement après ton premier duel ou match de tournoi Tekken."
              to="/tekken"
              cta="Découvrir le pôle Tekken"
            />

            <template v-else>
              <section class="gz-section" aria-labelledby="h-tk">
                <div class="gz-section-head">
                  <h2 id="h-tk" class="gz-section-title">Ton ladder</h2>
                  <RouterLink to="/tekken-ladder" class="gz-section-link">Voir le ladder</RouterLink>
                </div>
                <div class="gz-grid">
                  <div class="gz-stat">
                    <p class="gz-stat-label">Duels joués</p>
                    <p class="gz-stat-value">{{ tkTotal }}</p>
                    <p class="gz-stat-sub">{{ tkWinRate }} % de victoires</p>
                  </div>
                  <div class="gz-stat">
                    <p class="gz-stat-label">Bilan</p>
                    <p class="gz-stat-value me-bilan"><span class="gz-pos">{{ tkLadder.wins || 0 }} V</span> · <span class="gz-neg">{{ tkLadder.losses || 0 }} D</span></p>
                    <div class="gz-split" role="img" :aria-label="`${tkWinRate} % de victoires`">
                      <span :style="{ flex: tkLadder.wins || 0 }"></span><span style="flex: 0"></span><span :style="{ flex: tkLadder.losses || 0 }"></span>
                    </div>
                  </div>
                  <div class="gz-stat">
                    <p class="gz-stat-label">Série en cours</p>
                    <p :class="['gz-stat-value', tkLadder.streak > 0 ? 'gz-pos' : tkLadder.streak < 0 ? 'gz-neg' : '']">{{ Math.abs(tkLadder.streak || 0) || '—' }}</p>
                    <p class="gz-stat-sub">{{ streakText }}</p>
                  </div>
                  <div class="gz-stat">
                    <p class="gz-stat-label">Meilleure série</p>
                    <p class="gz-stat-value">{{ tkLadder.best_streak || 0 }}</p>
                    <p class="gz-stat-sub">victoires de suite</p>
                  </div>
                </div>
              </section>

              <section class="gz-section" aria-labelledby="h-duels">
                <div class="gz-section-head">
                  <h2 id="h-duels" class="gz-section-title">Derniers duels</h2>
                </div>
                <div class="gz-panel">
                  <p v-if="!tkDuels.length" class="me-empty">Aucun duel enregistré.</p>
                  <div v-else class="table-shell">
                    <table class="data-table me-table">
                      <thead>
                        <tr><th>Date</th><th>Adversaire</th><th class="text-center">Score</th><th class="text-right">ELO</th><th class="text-right">Résultat</th></tr>
                      </thead>
                      <tbody>
                        <tr v-for="d in tkDuels.slice(0, 8)" :key="d.id">
                          <td class="num me-muted">{{ fmtDate(d.played_at) }}</td>
                          <td class="me-strong">{{ d.p1_id === linkedPlayerId ? d.p2_name : d.p1_name }}</td>
                          <td class="num text-center me-strong">{{ d.score_p1 }} - {{ d.score_p2 }}</td>
                          <td :class="['num text-right', tkEloDelta(d) >= 0 ? 'gz-pos' : 'gz-neg']">{{ tkEloDelta(d) > 0 ? '+' : '' }}{{ tkEloDelta(d) }}</td>
                          <td class="text-right"><span :class="['gz-res', d.winner_id === linkedPlayerId ? 'gz-res-w' : 'gz-res-l']">{{ d.winner_id === linkedPlayerId ? 'Victoire' : 'Défaite' }}</span></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </template>
          </template>
        </template>

        <!-- ===================== PARAMÈTRES ===================== -->
        <div v-if="activeTab === 'settings'" class="gz-grid-2">

          <section class="gz-panel" aria-labelledby="h-infos">
            <div class="gz-panel-head"><h2 id="h-infos" class="gz-panel-title">Informations personnelles</h2></div>
            <div class="me-form-body">
              <div class="me-photo-row">
                <button type="button" class="btn" :disabled="uploadingPhoto" @click="$refs.photoInput?.click()">
                  <CameraIcon class="w-4 h-4" /> {{ uploadingPhoto ? 'Envoi…' : 'Changer la photo' }}
                </button>
                <span class="me-hint">Image, 2 Mo maximum.</span>
              </div>
              <form class="me-field" @submit.prevent="saveName">
                <label class="label" for="set-name">Nom affiché</label>
                <div class="me-inline">
                  <input id="set-name" v-model="formName" class="input" placeholder="Ton nom" autocomplete="nickname" />
                  <button type="submit" class="btn" :disabled="savingName || !nameChanged">
                    <Loader2Icon v-if="savingName" class="w-4 h-4 animate-spin" />
                    <template v-else>Enregistrer</template>
                  </button>
                </div>
              </form>
              <form class="me-field" @submit.prevent="saveEmail">
                <label class="label" for="set-email">Email</label>
                <div class="me-inline">
                  <input id="set-email" v-model="formEmail" type="email" class="input" placeholder="ton@email.com" autocomplete="email" />
                  <button type="submit" class="btn" :disabled="savingEmail || !emailChanged">
                    <Loader2Icon v-if="savingEmail" class="w-4 h-4 animate-spin" />
                    <template v-else>Enregistrer</template>
                  </button>
                </div>
                <p class="me-hint">Sert aussi d'identifiant de connexion.</p>
              </form>
              <div class="me-field">
                <label class="label" for="set-pid">ID joueur</label>
                <input id="set-pid" :value="linkedPlayerId || '—'" class="input" disabled />
                <p class="me-hint">L'identifiant joueur est géré par l'administrateur.</p>
              </div>
            </div>
          </section>

          <div class="gz-stack me-side">
            <section class="gz-panel" aria-labelledby="h-pwd">
              <div class="gz-panel-head"><h2 id="h-pwd" class="gz-panel-title">Mot de passe</h2></div>
              <form class="me-form-body" @submit.prevent="savePassword">
                <input type="text" class="hidden" :value="userEmail" autocomplete="username" aria-hidden="true" tabindex="-1" readonly />
                <div class="me-field">
                  <label class="label" for="pwd-current">Mot de passe actuel</label>
                  <input id="pwd-current" v-model="formCurrentPwd" type="password" class="input" autocomplete="current-password" />
                </div>
                <div class="me-field">
                  <label class="label" for="pwd-new">Nouveau mot de passe</label>
                  <input id="pwd-new" v-model="formNewPwd" type="password" class="input" placeholder="6 caractères minimum" autocomplete="new-password" />
                  <p v-if="formNewPwd && formNewPwd.length < 6" class="me-hint me-warn">Encore {{ 6 - formNewPwd.length }} caractère(s).</p>
                </div>
                <div class="me-field">
                  <label class="label" for="pwd-confirm">Confirmer le nouveau mot de passe</label>
                  <input id="pwd-confirm" v-model="formConfirmPwd" type="password" class="input" autocomplete="new-password" />
                  <p v-if="formConfirmPwd && formConfirmPwd !== formNewPwd" class="me-hint me-warn">Les deux mots de passe ne correspondent pas.</p>
                </div>
                <button type="submit" class="btn-primary me-submit" :disabled="savingPwd || !pwdReady">
                  <Loader2Icon v-if="savingPwd" class="w-4 h-4 animate-spin" />
                  <template v-else>Changer le mot de passe</template>
                </button>
              </form>
            </section>

            <section class="gz-panel" aria-labelledby="h-look">
              <div class="gz-panel-head"><h2 id="h-look" class="gz-panel-title">Apparence</h2></div>
              <div class="me-form-body">
                <div class="gz-seg gz-seg-soft" role="group" aria-label="Thème">
                  <button :class="{ on: theme.mode === 'light' }" :aria-pressed="theme.mode === 'light'" @click="theme.set('light')"><SunIcon class="w-4 h-4" /> Clair</button>
                  <button :class="{ on: theme.mode === 'dark' }" :aria-pressed="theme.mode === 'dark'" @click="theme.set('dark')"><MoonIcon class="w-4 h-4" /> Sombre</button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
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
import { BarChart2Icon, SettingsIcon, CameraIcon, Loader2Icon, SunIcon, MoonIcon } from 'lucide-vue-next'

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
    loadLiveTournaments()
    await load()
  } catch (_) {}
})

/* ---- En ce moment : dernière journée et tournois en cours ---- */
const lastDay = ref('')
const liveTournaments = ref({ efoot: [], tekken: [] })

async function loadLastDay() {
  lastDay.value = ''
  if (!selectedSeason.value) return
  try {
    const { data } = await api.get('/matchdays', { params: { season: selectedSeason.value } })
    const days = data?.days || []
    lastDay.value = days[days.length - 1] || ''
  } catch (_) {}
}

async function loadLiveTournaments() {
  const [e, t] = await Promise.allSettled([api.get('/tournaments'), api.get('/tekken/tournaments')])
  const live = (r) => (r.status === 'fulfilled' ? (r.value.data?.tournaments || []).filter((x) => x.status === 'live') : [])
  liveTournaments.value = { efoot: live(e), tekken: live(t) }
}

const upcoming = computed(() => {
  const out = []
  const live = liveTournaments.value[statsGame.value] || []
  if (statsGame.value === 'efoot' && lastDay.value) {
    out.push({
      key: 'day', primary: true, label: 'Dernière journée', title: fmtLongDay(lastDay.value),
      sub: 'Scores, classement du jour et feuille PDF', cta: 'Voir la journée',
      to: { path: '/journees', query: { day: lastDay.value } },
    })
  }
  if (live.length) {
    const t = live[0]
    out.push({
      key: 'tour', primary: !out.length, label: live.length > 1 ? `${live.length} tournois en cours` : 'Tournoi en cours',
      title: t.name, sub: `${t.participants_count || 0} participants`, cta: 'Ouvrir',
      to: { path: statsGame.value === 'tekken' ? '/tekken-tournois' : '/tournois', query: { t: t.id } },
    })
  }
  return out
})

function fmtLongDay(d) {
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  } catch (_) { return d }
}

/* ---- Affichage des chiffres ---- */
const currentSeasonLabel = computed(() => {
  const s = seasons.value.find((x) => x.id === selectedSeason.value)
  return s ? `saison ${seasonLabel(s)}` : 'saison'
})
const myDivision = computed(() => {
  const d = String(recentMatches.value[0]?.division || '')
  return d && d !== '-' ? `Division ${d.replace(/^D/i, '')}` : ''
})
const pct = computed(() => {
  const s = stats.value || {}
  const total = (s.wins || 0) + (s.draws || 0) + (s.losses || 0) || 1
  return { w: Math.round((s.wins || 0) * 100 / total), d: Math.round((s.draws || 0) * 100 / total), l: Math.round((s.losses || 0) * 100 / total) }
})
const goalDiff = computed(() => (stats.value?.goals_for || 0) - (stats.value?.goals_against || 0))
const avgFor = computed(() => (stats.value?.played ? stats.value.goals_for / stats.value.played : 0))
const avgAgainst = computed(() => (stats.value?.played ? stats.value.goals_against / stats.value.played : 0))
function fmtAvg(n) { return Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }

const resLetter = (m) => (m.gf > m.ga ? 'V' : m.gf < m.ga ? 'D' : 'N')
const resWord = (m) => (m.gf > m.ga ? 'Victoire' : m.gf < m.ga ? 'Défaite' : 'Nul')
const resClass = (m) => (m.gf > m.ga ? 'gz-res-w' : m.gf < m.ga ? 'gz-res-l' : 'gz-res-d')
const formLabel = computed(() => {
  const last = recentMatches.value.slice(0, 10)
  const w = last.filter((m) => m.gf > m.ga).length
  const l = last.filter((m) => m.gf < m.ga).length
  return `Forme sur les ${last.length} derniers matchs : ${w} victoire(s), ${last.length - w - l} nul(s), ${l} défaite(s)`
})

const tkTotal = computed(() => (tkLadder.value?.wins || 0) + (tkLadder.value?.losses || 0))
const tkWinRate = computed(() => (tkTotal.value ? Math.round((tkLadder.value.wins || 0) * 100 / tkTotal.value) : 0))
const streakText = computed(() => {
  const s = tkLadder.value?.streak || 0
  if (s > 0) return s > 1 ? 'victoires de suite' : 'victoire'
  if (s < 0) return s < -1 ? 'défaites de suite' : 'défaite'
  return 'aucune série en cours'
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
  loadLastDay()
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
.me { max-width: 1200px; margin: 0 auto; }

/* En-tête : qui je suis */
.me-hero {
  display: flex; flex-wrap: wrap; align-items: center; gap: 1.25rem 1.5rem;
  padding: 1.5rem 1.75rem; border-radius: 16px;
  background: var(--panel); border: 1px solid var(--border-soft);
}
.me-avatar {
  position: relative; display: grid; place-items: center; overflow: hidden;
  width: 84px; height: 84px; border-radius: 20px; padding: 0; border: 0;
  background: var(--input); cursor: default;
}
.me-avatar.editable { cursor: pointer; }
.me-avatar:disabled { opacity: 1; }
.me-avatar img { width: 100%; height: 100%; object-fit: cover; }
.me-avatar-letter { font-family: var(--font-title); font-weight: 700; font-size: 2rem; color: var(--accent-l); }
.me-avatar-overlay { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0,0,0,.45); color: #fff; opacity: 0; transition: opacity .15s; }
.me-avatar.editable:hover .me-avatar-overlay, .me-avatar.editable:focus-visible .me-avatar-overlay, .me-avatar-overlay.busy { opacity: 1; }
.me-id { flex: 1 1 280px; min-width: 0; }
.me-hello { margin: 0; color: var(--muted); font-size: .9rem; }
.me-name { margin: .1rem 0 .6rem; font-family: var(--font-title); font-weight: 700; font-size: clamp(1.9rem, 4vw, 2.5rem); line-height: 1; overflow-wrap: anywhere; }
.me-chips { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.me-public { padding: .2rem .4rem; }
.me-rank { display: flex; align-items: center; gap: 1.25rem; padding-left: 1.5rem; border-left: 1px solid var(--border-soft); }
.me-rank-text { text-align: right; }
.me-rank-detail { margin: .25rem 0 0; font-size: .875rem; color: var(--muted); }
.me-rank-detail strong { color: var(--text); }
.me-rank-num { margin: 0; font-family: var(--font-title); font-weight: 700; font-size: 4rem; line-height: .9; color: var(--green); }
.me-rank-num.tk { color: var(--accent); font-size: 3.25rem; }

/* Barre : onglets + jeu + saison */
.me-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; }
.me-bar-right { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; }
.me-season { width: auto; min-height: 48px; border-radius: 12px; }

/* Ce qui arrive */
.me-up-body { flex: 1 1 220px; min-width: 0; }
.me-soft { background: var(--panel); border-color: var(--border-soft); }
.me-soft .gz-eyebrow { color: var(--muted); }

/* Chiffres */
.me-bilan { font-size: 1.75rem; margin-bottom: .6rem; }
.me-split-sub { margin-top: .45rem; }
.me-skel { height: 128px; animation: me-pulse 1.2s ease-in-out infinite; }
@keyframes me-pulse { 50% { opacity: .55; } }

/* Matchs */
.me-form { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.me-form-label { font-size: .82rem; color: var(--muted); margin-right: .35rem; }
.me-table { min-width: 0; }
.me-table td, .me-table th { white-space: nowrap; }
.me-muted { color: var(--muted) !important; }
.me-strong { font-weight: 700; }
.me-empty { margin: 0; padding: 1.5rem 1.25rem; color: var(--muted); font-size: .9rem; }

/* Paramètres */
.me-form-body { display: flex; flex-direction: column; gap: 1.1rem; padding: 1.25rem; }
.me-field { display: flex; flex-direction: column; gap: .35rem; }
.me-inline { display: flex; gap: .5rem; }
.me-inline .input { flex: 1; min-width: 0; }
.me-inline .btn { flex: none; }
.me-hint { margin: 0; font-size: .78rem; color: var(--muted); }
.me-warn { color: var(--amber-l); }
.me-photo-row { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
.me-submit { align-self: flex-start; }
.me-side { gap: 1rem; }
.input:disabled { opacity: .65; }

@media (max-width: 640px) {
  .me-hero { padding: 1rem; gap: 1rem; }
  .me-avatar { width: 64px; height: 64px; border-radius: 16px; }
  .me-rank { width: 100%; padding: .9rem 0 0; border-left: 0; border-top: 1px solid var(--border-soft); justify-content: space-between; }
  .me-rank-text { text-align: left; }
  .me-rank-num { font-size: 3rem; }
  .me-bar, .me-bar-right { width: 100%; }
  .me-bar > .gz-seg { width: 100%; display: grid; grid-template-columns: 1fr 1fr; }
  .me-bar-right .gz-seg { flex: 1; display: grid; grid-template-columns: 1fr 1fr; }
  .me-bar-right .me-season { flex: none; max-width: 48%; }
  .me-id { flex: 1 1 0; }
  .me-name { font-size: 1.75rem; margin-bottom: .45rem; }
  /* Chiffres en deux colonnes, le bilan sur toute la largeur */
  .me .gz-grid { grid-template-columns: 1fr 1fr; gap: .65rem; }
  .me .gz-stat { padding: .9rem 1rem; }
  .me .gz-stat:nth-child(2) { grid-column: 1 / -1; order: -1; }
  .me .gz-stat:nth-child(4) { grid-column: 1 / -1; }
  .me .gz-stat:nth-child(4) .gz-stat-value small { display: inline; }
  .gz-stat-value { font-size: 1.6rem; }
  .gz-stat-value small { display: block; margin-top: .15rem; font-size: .7em; }
  .me-bilan { font-size: 1.4rem; }
}
@media (prefers-reduced-motion: reduce) { .me-skel { animation: none; } }
</style>
