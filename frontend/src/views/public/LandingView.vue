<template>
  <div class="landing fx-heads">

    <PublicNav />

    <!-- ── Hero ── -->
    <section id="top" ref="heroEl" class="hero">
      <m.div class="hero-bg mask-b-from-70%" aria-hidden="true" :style="{ y: bgY, scale: bgScale }">
        <video ref="heroVideoEl" class="hero-video" :key="heroVideo" :src="heroVideo" autoplay muted loop playsinline preload="none" poster="/assets/fond.png"></video>
        <div class="hero-tint"></div>
      </m.div>

      <m.div class="hero-content" :style="{ y: contentY, opacity: contentOpacity }">
        <div class="hero-main">
          <div class="hero-badges">
            <span class="hero-eyebrow animate-fade-in-down animate-duration-slow">{{ s.home.eyebrow }}</span>
            <a v-if="liveTournament" href="#resultats" class="hero-live animate-zoom-in animate-delay-500 animate-duration-slow" @click="setFeed(liveTournament.game_type === 'tekken' ? 'tekken' : 'efoot')">
              <span class="hero-live-dot"></span> En direct · {{ liveTournament.name }}
            </a>
          </div>
          <h1 class="hero-title fx-shimmer bg-linear-to-r from-gz-text via-(--accent-l) to-gz-text bg-clip-text text-transparent drop-shadow-[0_8px_28px_rgba(var(--accent-rgb),0.35)] animate-fade-in-up animate-delay-150 animate-duration-slower">{{ s.home.title }}</h1>
          <p class="hero-lead animate-fade-in-up animate-delay-300 animate-duration-slower">{{ s.home.lead }}</p>
          <div class="hero-cta animate-fade-in-up animate-delay-500 animate-duration-slower">
            <RouterLink v-if="!auth.isValid" to="/inscription" class="btn-primary cta-lg fx-sweep">{{ s.home.ctaPrimary }}</RouterLink>
            <RouterLink v-else to="/profil" class="btn-primary cta-lg fx-sweep">Mon espace</RouterLink>
            <a href="#univers" class="btn cta-lg">{{ s.home.ctaSecondary }}</a>
          </div>

          <div class="hero-stats animate-fade-in-up animate-delay-700 animate-duration-slower">
            <div class="hstat"><span class="hstat-n tabular-nums">{{ playersShown }}</span><span class="hstat-l">Joueurs</span></div>
            <div class="hstat"><span class="hstat-n tabular-nums">{{ tournamentsShown }}</span><span class="hstat-l">Tournois</span></div>
            <div class="hstat"><span class="hstat-n">2</span><span class="hstat-l">Jeux</span></div>
          </div>
        </div>

        <!-- Panneau flottant : derniere journee. Il remonte plus vite que le texte au defilement (parallax) -->
        <m.div v-if="heroPanel" class="hero-panel" :style="{ y: panelY }"
               :initial="{ opacity: 0, x: 70 }" :animate="{ opacity: 1, x: 0 }" :transition="{ duration: 0.9, delay: 0.55, ease: [0.22, 1, 0.36, 1] }">
          <div class="hp-head"><span class="hp-dot"></span>Dernière journée<span class="hp-date">{{ fmtDate(latestDay.day) }}</span></div>
          <div v-for="c in heroPanel.champs" :key="c.div" class="hp-champ">
            <TrophyIcon class="hp-trophy" />
            <span class="hp-champ-meta"><small>Champion {{ c.div }}</small><strong>{{ c.id }}</strong></span>
          </div>
          <template v-if="heroPanel.top.length">
            <div class="hp-sep"></div>
            <div class="hp-title">Top D1</div>
            <div v-for="(r, i) in heroPanel.top" :key="r.id" class="hp-row">
              <span class="hp-rank">{{ i + 1 }}</span><span class="hp-name">{{ r.id }}</span><span class="hp-pts">{{ r.PTS }} pts</span>
            </div>
          </template>
          <RouterLink to="/efootball/journees" class="hp-link">Voir les journées <ArrowRightIcon class="w-3.5 h-3.5" /></RouterLink>
        </m.div>
</m.div>
    </section>

    <!-- ── Les deux univers ── -->
    <section id="univers" class="section univers">
      <m.div v-bind="revealOnScroll" class="section-head">
        <h2>Deux univers, un seul club</h2>
        <p>Choisis ton terrain de jeu.</p>
      </m.div>

      <div class="univers-grid">
        <m.div v-bind="revealLeft">
        <article v-tilt class="uni-card uni-efoot" @mouseenter="game.set('efoot')">
          <ParallaxImage :src="mediaUrl(s.efoot.cardImage) || '/fonds/efootball-bg.png'" alt="eFootball" />
          <div class="uni-body">
            <span class="uni-tag">eFootball</span>
            <h3>{{ s.efoot.cardTitle }}</h3>
            <p>{{ s.efoot.cardText }}</p>
            <RouterLink to="/efootball" class="btn-primary fx-sweep">Entrer <ArrowRightIcon class="w-4 h-4" /></RouterLink>
          </div>
        </article>
        </m.div>

        <m.div v-bind="revealRight">
        <article v-tilt class="uni-card uni-tekken" @mouseenter="game.set('tekken')">
          <ParallaxImage :src="mediaUrl(s.tekken.cardImage) || '/fonds/tekken-bg.png'" alt="Tekken" />
          <div class="uni-body">
            <span class="uni-tag tekken">Tekken</span>
            <h3>{{ s.tekken.cardTitle }}</h3>
            <p>{{ s.tekken.cardText }}</p>
            <RouterLink to="/tekken" class="btn-primary fx-sweep">Découvrir <ArrowRightIcon class="w-4 h-4" /></RouterLink>
          </div>
        </article>
        </m.div>
      </div>
    </section>

    <!-- ── Annonces du club ── -->
    <m.section v-bind="revealOnScroll" class="section news-section">
      <NewsAnnouncements />
    </m.section>

    <!-- ── Compétition (eFootball / Tekken) ── -->
    <section id="resultats" class="section">
      <m.div v-bind="revealOnScroll" class="section-head">
        <h2>Compétition</h2>
        <p>Résultats &amp; tournois du club.</p>
      </m.div>

      <div class="comp-tabs">
        <button :class="['ct', { on: feedGame === 'efoot' }]" @click="setFeed('efoot')">eFootball</button>
        <button :class="['ct', { on: feedGame === 'tekken' }]" @click="setFeed('tekken')">Tekken</button>
      </div>

      <Transition mode="out-in" enter-active-class="animate-fade-in-up animate-duration-fast" leave-active-class="animate-fade-out animate-duration-faster">
      <!-- eFootball -->
      <div v-if="feedGame === 'efoot'" key="efoot">
        <h3 class="comp-sub">Derniers résultats <span v-if="latestDay?.day" class="comp-sub-day">· {{ fmtDate(latestDay.day) }}</span></h3>
        <div class="res-grid">
          <!-- Champions -->
          <div class="champs-col">
            <m.div v-if="latestDay?.champions?.d1?.id" v-bind="rowReveal" :transition="stagger(0)" class="champ-card">
              <TrophyIcon class="champ-crown-icon" />
              <div class="champ-meta"><span class="champ-div">Champion D1</span><strong>{{ latestDay.champions.d1.id }}</strong></div>
            </m.div>
            <m.div v-if="latestDay?.champions?.d2?.id" v-bind="rowReveal" :transition="stagger(1)" class="champ-card">
              <TrophyIcon class="champ-crown-icon" />
              <div class="champ-meta"><span class="champ-div">Champion D2</span><strong>{{ latestDay.champions.d2.id }}</strong></div>
            </m.div>
            <div v-if="!latestDay?.champions?.d1?.id && !latestDay?.champions?.d2?.id" class="champ-empty">
              Aucun champion enregistré.
            </div>
          </div>
          <!-- Top D1 -->
          <div class="mini-board">
            <div class="mini-head">Top D1</div>
            <EmptyState v-if="!topD1.length" compact title="Classement à venir" hint="Il apparaîtra après la première journée confirmée." />
            <m.div v-for="(r, i) in topD1" :key="r.id" v-bind="rowReveal" :transition="stagger(i)" class="mini-row">
              <span class="mini-rank">{{ i + 1 }}</span>
              <span class="mini-name">{{ r.id }}</span>
              <span class="mini-pts">{{ r.PTS }} pts</span>
            </m.div>
          </div>
          <!-- Top D2 -->
          <div class="mini-board">
            <div class="mini-head">Top D2</div>
            <EmptyState v-if="!topD2.length" compact title="Classement à venir" hint="Il apparaîtra après la première journée confirmée." />
            <m.div v-for="(r, i) in topD2" :key="r.id" v-bind="rowReveal" :transition="stagger(i)" class="mini-row">
              <span class="mini-rank">{{ i + 1 }}</span>
              <span class="mini-name">{{ r.id }}</span>
              <span class="mini-pts">{{ r.PTS }} pts</span>
            </m.div>
          </div>
        </div>

        <h3 class="comp-sub" style="margin-top:2.25rem">Tournois</h3>
        <div v-if="tournaments.length" class="tourn-grid">
          <m.div v-for="(t, i) in tournaments.slice(0, 6)" :key="t.id" v-bind="revealOnScroll" :transition="staggerScroll(i % 3)" class="tourn-wrap">
          <article v-spot class="tourn-card">
            <div class="tourn-top">
              <span :class="['tourn-status', t.status === 'live' ? 'live' : '']">{{ t.status === 'live' ? 'En cours' : 'Terminé' }}</span>
              <span class="tourn-fmt">{{ formatLabel(t.format) }}</span>
            </div>
            <h3 class="tourn-name">{{ t.name }}</h3>
            <div class="tourn-meta">
              <span>{{ t.participants_count }} joueurs</span>
              <span v-if="t.winner_name"><TrophyIcon class="w-3 h-3 inline" style="color:#eab308" /> {{ t.winner_name }}</span>
            </div>
          </article>
          </m.div>
        </div>
        <EmptyState v-else title="Aucun tournoi pour le moment" hint="Les prochaines compétitions du club apparaîtront ici dès leur création." />
      </div>

      <!-- Tekken -->
      <div v-else key="tekken">
        <h3 class="comp-sub">Top Ladder</h3>
        <EmptyState v-if="!tkLadder.length" title="Ladder vide" hint="Un joueur y entre après son premier duel ou match de tournoi." />
        <div v-else class="mini-boards">
          <div class="mini-board" style="flex:1">
            <div class="mini-head">Ladder ELO</div>
            <m.div v-for="(p, i) in tkLadder.slice(0, 5)" :key="p.player_id" v-bind="rowReveal" :transition="stagger(i)" class="mini-row">
              <span class="mini-rank">{{ i + 1 }}</span>
              <span class="mini-name">{{ p.name }}</span>
              <span class="mini-pts">{{ p.elo }} ELO</span>
            </m.div>
          </div>
        </div>

        <h3 class="comp-sub" style="margin-top:2.25rem">Derniers duels</h3>
        <div v-if="tkDuels.length" class="tk-duels-feed">
          <m.article v-for="(d, i) in tkDuels.slice(0, 6)" :key="d.id" v-bind="rowReveal" :transition="stagger(i)" class="tk-duel-row">
            <span class="tk-duel-date">{{ fmtDateShort(d.played_at) }}</span>
            <span :class="{ 'tk-duel-winner': d.winner_id === d.p1_id }">{{ d.p1_name }}</span>
            <span class="tk-duel-score">{{ d.score_p1 }} - {{ d.score_p2 }}</span>
            <span :class="{ 'tk-duel-winner': d.winner_id === d.p2_id }">{{ d.p2_name }}</span>
          </m.article>
        </div>
        <EmptyState v-else title="Aucun duel enregistré" hint="Les duels classés entre membres s'afficheront ici." />

        <div style="margin-top:1.5rem">
          <RouterLink to="/tekken" class="btn-primary cta-lg fx-sweep">Découvrir le pôle Tekken</RouterLink>
        </div>
      </div>
      </Transition>
    </section>

    <!-- ── Découvrir le club ── -->
    <m.section v-bind="revealOnScroll" class="section discover">
      <m.div v-bind="revealOnScroll" class="section-head">
        <h2>Découvre le club</h2>
        <p>Champions, records et membres — explore ce que le club a déjà accompli.</p>
      </m.div>
      <div class="discover-grid">
        <m.div v-bind="revealOnScroll" :transition="staggerScroll(0)" class="discover-wrap">
        <RouterLink to="/palmares" v-tilt class="discover-card">
          <TrophyIcon class="discover-ic" />
          <span class="discover-label">Palmarès</span>
          <p v-if="discoverChampion" class="discover-detail">Champion actuel : <strong>{{ discoverChampion }}</strong></p>
          <p v-else class="discover-detail">L'historique des champions de chaque saison</p>
          <span class="discover-link">Voir le palmarès <ArrowRightIcon class="w-3.5 h-3.5" /></span>
        </RouterLink>
        </m.div>

        <m.div v-bind="revealOnScroll" :transition="staggerScroll(1)" class="discover-wrap">
        <RouterLink to="/records" v-tilt class="discover-card">
          <ZapIcon class="discover-ic" />
          <span class="discover-label">Records</span>
          <p v-if="discoverRecord" class="discover-detail">{{ discoverRecord }}</p>
          <p v-else class="discover-detail">Les performances qui marquent l'histoire du club</p>
          <span class="discover-link">Voir les records <ArrowRightIcon class="w-3.5 h-3.5" /></span>
        </RouterLink>
        </m.div>

        <m.div v-bind="revealOnScroll" :transition="staggerScroll(2)" class="discover-wrap">
        <RouterLink to="/membres" v-tilt class="discover-card">
          <UsersIcon class="discover-ic" />
          <span class="discover-label">Membres</span>
          <p class="discover-detail">{{ stats.players !== '—' ? stats.players + ' membre(s) actif(s)' : 'La communauté qui fait vivre le club' }}</p>
          <span class="discover-link">Voir l'annuaire <ArrowRightIcon class="w-3.5 h-3.5" /></span>
        </RouterLink>
        </m.div>
      </div>
    </m.section>

    <!-- ── CTA final ── -->
    <m.section v-bind="revealOnScroll" v-if="!auth.isValid" class="section join-band">
      <h2>Prêt à rejoindre la communauté ?</h2>
      <p>Crée ta demande d'adhésion et entre dans la compétition.</p>
      <RouterLink to="/inscription" class="btn-primary cta-lg fx-glow fx-sweep">Devenir membre</RouterLink>
    </m.section>

    <PublicFooter />

  </div>
</template>

<script setup>
import EmptyState from '@/components/ui/EmptyState.vue'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
import { ref, computed, onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { ArrowRightIcon, TrophyIcon, ZapIcon, UsersIcon } from 'lucide-vue-next'
import PublicNav from '@/components/public/PublicNav.vue'
import PublicFooter from '@/components/public/PublicFooter.vue'
import NewsAnnouncements from '@/components/NewsAnnouncements.vue'
import { useGameStore } from '@/stores/game'
import { useSiteSettings } from '@/stores/siteSettings'
import { resolveBaseURL, mediaUrl } from '@/composables/useAPI'
import { useHeroVideo } from '@/composables/useHeroVideo'
import { vTilt, vSpot, useCountUp } from '@/composables/useFx'
import ParallaxImage from '@/components/ui/ParallaxImage.vue'
import { m, useScroll, useTransform, useReducedMotion } from 'motion-v'
import { rowReveal, stagger, revealOnScroll, revealLeft, revealRight, staggerScroll } from '@/composables/useMotionPresets'

// ── Heros : plusieurs couches qui defilent a des vitesses differentes ──
const heroEl = ref(null)
const reduceMotion = useReducedMotion()
const { scrollYProgress: heroP } = useScroll({ target: heroEl, offset: ['start start', 'end start'] })
const still = reduceMotion.value
const compact = typeof window !== 'undefined' && window.matchMedia('(max-width: 1099px)').matches
const bgY = useTransform(heroP, [0, 1], still ? ['0%', '0%'] : ['0%', '26%'])         // le fond recule
const bgScale = useTransform(heroP, [0, 1], still ? [1, 1] : [1, 1.12])
const contentY = useTransform(heroP, [0, 1], still ? ['0%', '0%'] : ['0%', '-12%'])    // le texte monte un peu
const contentOpacity = useTransform(heroP, [0, 0.75], still ? [1, 1] : [1, 0])
const panelY = useTransform(heroP, [0, 1], still || compact ? ['0%', '0%'] : ['0%', '-34%'])     // le panneau monte plus vite : profondeur

const heroVideoEl = ref(null)
useHeroVideo(heroVideoEl)

const game = useGameStore()
const site = useSiteSettings()
const s = computed(() => site.settings)

const heroVideo = computed(() => mediaUrl(game.isTekken ? s.value.tekken.heroVideo : s.value.efoot.heroVideo))

// Onglet de la section Compétition (résultats + tournois)
const feedGame = ref('efoot')
function setFeed(g) {
  feedGame.value = g
  game.set(g) // bascule l'accent (bleu / orange)
}

const tournaments = ref([])
const liveTournament = computed(() => (tournaments.value || []).find(t => t.status === 'live') || null)
const latestDay   = ref(null)
const topD1       = ref([])
const topD2       = ref([])
const stats       = ref({ players: '—', tournaments: '—' })
// Les chiffres du héros comptent de 0 jusqu'à leur valeur à l'arrivée des données
const playersShown     = useCountUp(computed(() => stats.value.players))
const tournamentsShown = useCountUp(computed(() => stats.value.tournaments))
const heroPanel = computed(() => {
  const ch = latestDay.value?.champions || {}
  const champs = ['d1', 'd2'].filter(k => ch[k]?.id).map(k => ({ div: k.toUpperCase(), id: ch[k].id }))
  const top = topD1.value.slice(0, 3)
  return champs.length || top.length ? { champs, top } : null
})
const tkLadder    = ref([])
const tkDuels     = ref([])
const discoverChampion = ref('')
const discoverRecord   = ref('')

const FORMAT_LABELS = {
  single_elimination: 'Élimination',
  double_elimination: 'Double élim.',
  round_robin: 'Round Robin',
  groups_knockout: 'Groupes + KO',
}
const formatLabel = f => FORMAT_LABELS[f] || f || ''

function fmtDate(d) {
  if (!d) return '—'
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
  } catch (_) { return d }
}

function fmtDateShort(d) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}

async function getJSON(path) {
  const r = await fetch(resolveBaseURL() + path, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

onMounted(async () => {
  try {
    const data = await getJSON('/public/tournaments')
    tournaments.value = data.tournaments || data || []
    stats.value.tournaments = tournaments.value.length || '—'
  } catch (_) {}

  try {
    const data = await getJSON('/public/latest-day')
    latestDay.value = data || null
    topD1.value = (data?.d1?.members || []).slice(0, 5)
    topD2.value = (data?.d2?.members || []).slice(0, 5)
  } catch (_) {}

  try {
    const [lr, dr] = await Promise.all([
      getJSON('/tekken/ladder'),
      getJSON('/tekken/duels?limit=6'),
    ])
    tkLadder.value = lr.ladder || []
    tkDuels.value = dr.duels || []
  } catch (_) {}

  try {
    const data = await getJSON('/public/members')
    stats.value.players = (data.members || []).length || '—'
  } catch (_) {}

  try {
    const data = await getJSON('/public/palmares')
    const champ = (data.seasons || []).find(s => s.podium?.length)?.podium?.[0]
    if (champ) discoverChampion.value = champ.name || champ.id
  } catch (_) {}

  try {
    const data = await getJSON('/public/records')
    const r = data.records || {}
    if (r.carton) discoverRecord.value = `Plus large victoire : ${r.carton.winner_name} ${r.carton.wScore}-${r.carton.lScore}`
    else if (r.best_streak) discoverRecord.value = `Meilleure série : ${r.best_streak.name} (${r.best_streak.streak} journées)`
  } catch (_) {}
})
</script>

<style scoped>
.landing { position: relative; z-index: 1; color: var(--text); }

/* ── Nav ── */
.lnav {
  position: sticky; top: 0; z-index: 50;
  background: color-mix(in srgb, var(--bg) 80%, transparent);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border);
}
.lnav-inner {
  max-width: none; height: 4rem;
  display: flex; align-items: center; gap: 1.25rem; padding: 0 clamp(1.25rem, 4vw, 4rem);
}
.brand { display: inline-flex; align-items: center; gap: .55rem; text-decoration: none; color: var(--text); font-family: var(--font-title); }
.brand-mark { color: var(--accent); font-size: 1.3rem; line-height: 1; }
.brand-logo { width: 34px; height: 34px; border-radius: 8px; object-fit: cover; flex: none; }
.brand-text { display: flex; flex-direction: column; line-height: 1; font-weight: 700; letter-spacing: .06em; }
.brand-sub { font-size: .58rem; color: var(--muted); letter-spacing: .22em; margin-top: 2px; }

.lnav-links { display: none; gap: 1.4rem; margin-left: 1rem; }
.lnav-links a { color: var(--muted); text-decoration: none; font-size: .9rem; font-weight: 600; font-family: var(--font-title); letter-spacing: .03em; transition: color .15s; }
.lnav-links a:hover { color: var(--accent-l); }

.lnav-right { display: flex; align-items: center; gap: .6rem; margin-left: auto; }

.game-switch { display: inline-flex; padding: 3px; border-radius: 999px; border: 1px solid var(--border); background: color-mix(in srgb, var(--card) 70%, transparent); }
.gs-btn { padding: .28rem .8rem; border: none; background: transparent; color: var(--muted); font-size: .8rem; font-weight: 700; font-family: var(--font-title); letter-spacing: .04em; border-radius: 999px; cursor: pointer; transition: all .18s; }
.gs-btn.active { background: var(--accent); color: #fff; box-shadow: 0 3px 12px rgba(var(--accent-rgb), .35); }

.btn-login { display: none; }
.btn-join { font-family: var(--font-title); letter-spacing: .03em; }

/* ── Hero ── */
.hero { position: relative; min-height: 88vh; min-height: 88svh; display: grid; align-items: center; overflow: clip; }
.hero-bg { position: absolute; inset: 0; z-index: 0; }
.hero-video { width: 100%; height: 100%; object-fit: cover; opacity: .42; }
.hero-tint {
  position: absolute; inset: 0;
  background:
    radial-gradient(70vw 60vh at 18% 12%, rgba(var(--accent-rgb), .28), transparent 60%),
    linear-gradient(180deg, rgba(3,8,22,.55), rgba(3,8,22,.9));
}
.hero-content { position: relative; z-index: 1; max-width: none; width: 100%; padding: 4rem clamp(1.25rem, 4vw, 4rem); display: grid; gap: 2.5rem; align-items: center; }
.hero-main { min-width: 0; }
.hero-panel {
  display: block; width: 100%; max-width: 26rem; padding: 1.1rem 1.2rem;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border)); border-radius: 18px;
  background: color-mix(in srgb, var(--card) 62%, transparent); backdrop-filter: blur(16px);
  box-shadow: 0 30px 70px -30px rgba(var(--accent-rgb), .55);
}
.tourn-wrap, .discover-wrap { height: 100%; }
.tourn-wrap > .tourn-card, .discover-wrap > .discover-card { height: 100%; }
.hero-badges { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
.hero-eyebrow { display: inline-block; font-family: var(--font-title); font-weight: 700; letter-spacing: .28em; text-transform: uppercase; font-size: .72rem; color: var(--accent-l); padding: .3rem .8rem; border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); border-radius: 999px; }
.hero-live {
  display: inline-flex; align-items: center; gap: .45rem; text-decoration: none;
  font-family: var(--font-title); font-weight: 700; font-size: .72rem; letter-spacing: .06em; text-transform: uppercase;
  color: #fff; padding: .3rem .75rem; border-radius: 999px;
  background: linear-gradient(90deg, #ef4444, #f97316);
  box-shadow: 0 4px 14px rgba(239,68,68,.35);
  max-width: 60vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.hero-live-dot { width: 7px; height: 7px; border-radius: 50%; background: #fff; flex: none; animation: live-pulse 1.4s infinite; }
@keyframes live-pulse { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .4; transform: scale(.7); } }
.hero-title { font-family: var(--font-title); font-weight: 700; font-size: clamp(2.8rem, 8vw, 6rem); line-height: .96; letter-spacing: .02em; margin: 0 0 1.25rem; text-transform: uppercase; }
.hero-lead { max-width: 38rem; color: var(--muted); font-size: clamp(1rem, 2.2vw, 1.2rem); line-height: 1.6; margin: 0 0 2rem; }
.hero-lead strong { color: var(--text); }
.hero-cta { display: flex; flex-wrap: wrap; gap: .8rem; margin-bottom: 2.75rem; }
.cta-lg { padding: .8rem 1.6rem; font-size: 1rem; border-radius: .7rem; }

.hero-stats { display: flex; gap: 2.5rem; flex-wrap: wrap; }
.hstat { display: flex; flex-direction: column; }
.hstat-n { font-family: var(--font-title); font-weight: 700; font-size: 2rem; line-height: 1; color: var(--accent-l); }
.hstat-l { font-size: .8rem; color: var(--muted); text-transform: uppercase; letter-spacing: .12em; margin-top: .3rem; }

/* ── Panneau du heros ── */
.hp-head { display: flex; align-items: center; gap: .5rem; font-family: var(--font-title); font-weight: 700; font-size: .72rem; letter-spacing: .14em; text-transform: uppercase; color: var(--accent-l); margin-bottom: .9rem; }
.hp-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); animation: live-pulse 1.8s infinite; }
.hp-date { margin-left: auto; color: var(--muted); letter-spacing: .04em; text-transform: none; font-weight: 500; }
.hp-champ { display: flex; align-items: center; gap: .75rem; padding: .6rem 0; }
.hp-trophy { width: 1.35rem; height: 1.35rem; color: #eab308; flex: none; }
.hp-champ-meta { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }
.hp-champ-meta small { font-size: .66rem; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); }
.hp-champ-meta strong { font-family: var(--font-title); font-size: 1.15rem; letter-spacing: .02em; }
.hp-sep { height: 1px; background: var(--border); margin: .6rem 0 .8rem; }
.hp-title { font-family: var(--font-title); font-weight: 700; font-size: .72rem; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); margin-bottom: .3rem; }
.hp-row { display: flex; align-items: center; gap: .7rem; padding: .3rem 0; font-size: .9rem; }
.hp-rank { width: 1.2rem; text-align: center; font-family: var(--font-title); font-weight: 700; color: var(--accent-l); }
.hp-name { flex: 1; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hp-pts { color: var(--muted); font-size: .8rem; }
.hp-link { display: inline-flex; align-items: center; gap: .35rem; margin-top: .9rem; color: var(--accent-l); font-weight: 700; font-size: .82rem; text-decoration: none; }

/* ── Sections ── */
.section { max-width: none; padding: 4rem clamp(1.25rem, 4vw, 4rem); }
.news-section { padding-bottom: 0; }
.section-head { margin-bottom: 2rem; }
.section-head h2 { font-family: var(--font-title); font-weight: 700; font-size: clamp(1.6rem, 4vw, 2.4rem); text-transform: uppercase; letter-spacing: .04em; margin: 0 0 .4rem; }
.section-head h2::after { content: ''; display: block; width: 3rem; height: 3px; margin-top: .7rem; border-radius: 3px; background: var(--accent); }
.section-head p { color: var(--muted); margin: 0; }

/* ── Univers ── */
.univers-grid { display: grid; gap: 1.25rem; grid-template-columns: 1fr; }
.univers-grid > div { height: 100%; }
.univers-grid > div > .uni-card { height: 100%; }
.uni-card { position: relative; border: 1px solid var(--border); border-radius: 16px; overflow: hidden; background: var(--card); transition: transform .2s, border-color .2s, box-shadow .2s; }
@media (hover: hover) { .uni-card:hover { transform: translateY(-4px); border-color: color-mix(in srgb, var(--accent) 55%, var(--border)); box-shadow: 0 18px 40px rgba(3,8,24,.5); } }
.uni-media { display: block; width: 100%; height: clamp(200px, 24vw, 320px); object-fit: cover; object-position: center; background: #0a1428; }
.uni-body { position: relative; padding: 1.25rem 1.4rem 1.5rem; border-top: 1px solid var(--border); }
.uni-tag { display: inline-block; font-family: var(--font-title); font-weight: 700; letter-spacing: .1em; text-transform: uppercase; font-size: .72rem; color: #fff; background: #3b82f6; padding: .25rem .7rem; border-radius: 999px; margin-bottom: .7rem; }
.uni-tag.tekken { background: #ff5a2c; }
.uni-body h3 { font-family: var(--font-title); font-weight: 700; font-size: 1.5rem; text-transform: uppercase; letter-spacing: .03em; margin: 0 0 .5rem; }
.uni-body p { color: var(--muted); line-height: 1.55; margin: 0 0 1.25rem; }
.soon { opacity: .6; cursor: not-allowed; }

/* ── Compétition (onglets) ── */
.comp-tabs { display: inline-flex; gap: .4rem; padding: 4px; border: 1px solid var(--border); border-radius: 999px; background: var(--card); margin-bottom: 1.75rem; }
.ct { padding: .45rem 1.2rem; border: none; background: transparent; color: var(--muted); font-family: var(--font-title); font-weight: 700; letter-spacing: .03em; text-transform: uppercase; font-size: .84rem; border-radius: 999px; cursor: pointer; transition: all .18s; }
.ct.on { background: var(--accent); color: #fff; box-shadow: 0 3px 12px rgba(var(--accent-rgb), .35); }
.comp-sub { font-family: var(--font-title); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; font-size: 1.1rem; margin: 0 0 1.1rem; }
.comp-sub-day { color: var(--muted); font-weight: 500; font-size: .85rem; }
.soon-box { text-align: center; border: 1px solid var(--border); border-radius: 16px; background: var(--card); padding: 3rem 1.5rem; }
.soon-ic { width: 2.4rem; height: 2.4rem; color: var(--accent); margin: 0 auto .8rem; }
.soon-box h3 { font-family: var(--font-title); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; font-size: 1.4rem; margin: 0 0 .5rem; }
.soon-box p { color: var(--muted); max-width: 34rem; margin: 0 auto 1.5rem; }

/* ── Résultats ── */
.res-grid { display: grid; gap: 1.1rem; grid-template-columns: 1fr; align-items: start; }
.champs-col { display: grid; gap: 1rem; align-content: start; }
.champ-card { display: flex; align-items: center; gap: .9rem; padding: 1.1rem 1.3rem; background: var(--card); border: 1px solid var(--border); border-radius: 14px; }
.champ-crown { font-size: 1.8rem; line-height: 1; }
.champ-crown-icon { width: 1.5rem; height: 1.5rem; color: #eab308; }
.champ-meta { display: flex; flex-direction: column; min-width: 0; }
.champ-div { font-size: .72rem; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); }
.champ-card strong { font-family: var(--font-title); font-size: 1.3rem; letter-spacing: .02em; }
.champ-empty { color: var(--muted); padding: 1rem 0; }

.mini-board { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; background: var(--card); }
.mini-empty { padding: .8rem 1rem; color: var(--muted); font-size: .85rem; }
.mini-head { padding: .6rem 1rem; font-family: var(--font-title); font-weight: 700; letter-spacing: .05em; text-transform: uppercase; font-size: .78rem; color: var(--muted); background: var(--panel); border-bottom: 1px solid var(--border); }
.mini-row { display: flex; align-items: center; gap: .9rem; padding: .55rem 1rem; border-bottom: 1px solid color-mix(in srgb, var(--border) 50%, transparent); }
.mini-row:last-child { border-bottom: none; }
.mini-rank { width: 1.4rem; text-align: center; font-family: var(--font-title); font-weight: 700; color: var(--accent-l); }
.mini-name { flex: 1; font-weight: 600; }
.mini-pts { color: var(--muted); font-size: .85rem; }

/* ── Tournois ── */
.tourn-grid { display: grid; gap: 1rem; grid-template-columns: 1fr; }
.tourn-card { border: 1px solid var(--border); border-radius: 14px; padding: 1.1rem 1.2rem; background: var(--card); transition: transform .18s, border-color .18s; }
@media (hover: hover) { .tourn-card:hover { transform: translateY(-3px); border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); } }
.tourn-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: .7rem; }
.tourn-status { font-size: .68rem; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); padding: .2rem .6rem; border-radius: 999px; border: 1px solid var(--border); }
.tourn-status.live { color: #fff; background: var(--accent); border-color: var(--accent); }
.tourn-fmt { font-size: .75rem; color: var(--muted); }
.tourn-name { font-family: var(--font-title); font-weight: 700; font-size: 1.15rem; letter-spacing: .02em; margin: 0 0 .6rem; }
.tourn-meta { display: flex; justify-content: space-between; color: var(--muted); font-size: .85rem; }
.empty { color: var(--muted); }

/* ── Tekken duels feed ── */
.tk-duels-feed { display: flex; flex-direction: column; gap: .4rem; }
.tk-duel-row { display: flex; align-items: center; gap: .6rem; padding: .55rem .9rem; background: var(--card); border: 1px solid var(--border); border-radius: 10px; font-size: .88rem; }
.tk-duel-date { font-size: .7rem; color: var(--muted); min-width: 3rem; }
.tk-duel-score { font-family: var(--font-title); font-weight: 800; font-size: 1rem; min-width: 3rem; text-align: center; }
.tk-duel-winner { color: var(--accent-l); font-weight: 700; }

/* ── Découvrir le club ── */
.discover-grid { display: grid; gap: 1.1rem; grid-template-columns: 1fr; }
.discover-card {
  display: flex; flex-direction: column; align-items: flex-start; gap: .3rem;
  padding: 1.4rem 1.3rem; border: 1px solid var(--border); border-radius: 16px;
  background: var(--card); text-decoration: none; color: var(--text);
  transition: transform .18s, border-color .18s, box-shadow .18s;
}
@media (hover: hover) { .discover-card:hover { transform: translateY(-3px); border-color: color-mix(in srgb, var(--accent) 50%, var(--border)); box-shadow: 0 14px 30px rgba(3,8,24,.35); } }
.discover-ic { width: 1.7rem; height: 1.7rem; color: var(--accent-l); margin-bottom: .3rem; }
.discover-label { font-family: var(--font-title); font-weight: 800; text-transform: uppercase; letter-spacing: .04em; font-size: 1.05rem; }
.discover-detail { color: var(--muted); font-size: .85rem; margin: 0; line-height: 1.4; min-height: 2.6em; }
.discover-detail strong { color: var(--text); }
.discover-link { display: inline-flex; align-items: center; gap: .35rem; color: var(--accent-l); font-weight: 700; font-size: .85rem; margin-top: .4rem; }

/* ── Join band ── */
.join-band { text-align: center; }
.join-band h2 { font-family: var(--font-title); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; font-size: clamp(1.6rem, 4vw, 2.4rem); margin: 0 0 .6rem; }
.join-band p { color: var(--muted); margin: 0 0 1.6rem; }

/* ── Footer ── */
.lfoot { border-top: 1px solid var(--border); background: color-mix(in srgb, var(--bg) 85%, transparent); }
.lfoot-inner { max-width: none; padding: 1.5rem clamp(1.25rem, 4vw, 4rem); display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; justify-content: space-between; }
.lfoot-copy { color: var(--muted); font-size: .85rem; }

/* ── Mobile : les tournois défilent en carrousel (au lieu de 6 cartes empilées) ── */
@media (max-width: 719px) {
  .tourn-grid {
    display: flex; gap: .8rem; overflow-x: auto; overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory; scrollbar-width: none;
    margin-inline: calc(-1 * clamp(1.25rem, 4vw, 4rem)); padding-inline: clamp(1.25rem, 4vw, 4rem);
    scroll-padding-inline: clamp(1.25rem, 4vw, 4rem); padding-bottom: .4rem;
  }
  .tourn-grid::-webkit-scrollbar { display: none; }
  .tourn-wrap { flex: 0 0 min(80%, 19rem); scroll-snap-align: start; }
}

/* ── Responsive ── */
@media (min-width: 720px) {
  .univers-grid { grid-template-columns: 1fr 1fr; }
  .discover-grid { grid-template-columns: repeat(3, 1fr); }
  .tourn-grid { grid-template-columns: repeat(2, 1fr); }
  .res-grid { grid-template-columns: 1fr 1fr; }
}
@media (min-width: 1100px) {
  .hero-content { grid-template-columns: minmax(0, 1.4fr) minmax(300px, .6fr); }
  .hero-panel { justify-self: end; padding: 1.2rem 1.3rem; }
  .lnav-links { display: flex; }
  .btn-login { display: inline-flex; }
  .tourn-grid { grid-template-columns: repeat(3, 1fr); }
  .res-grid { grid-template-columns: minmax(260px, 1fr) 1fr 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .uni-card, .tourn-card { transition: none; }
}
</style>
