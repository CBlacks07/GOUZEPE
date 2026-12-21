<template>
  <AppLayout season-label="Administration">
    <div class="page-wrap console gz-stack">
      <PageHeader kicker="Administration" title="Tableau de bord" sub="Ce qui demande ton attention, puis l'accès à chaque pôle du club.">
        <RouterLink to="/admin/journees" class="btn-primary"><CalendarPlusIcon class="w-4 h-4" /> Saisir une journée</RouterLink>
        <RouterLink to="/admin/tournois" class="btn"><TrophyIcon class="w-4 h-4" /> Nouveau tournoi</RouterLink>
        <RouterLink to="/admin/joueurs" class="btn"><UserPlusIcon class="w-4 h-4" /> Ajouter un joueur</RouterLink>
      </PageHeader>

      <!-- Ce qui demande une action, avant les raccourcis -->
      <section class="gz-section" aria-labelledby="todo-title">
        <div class="gz-section-head"><h2 id="todo-title" class="gz-section-title">À traiter</h2></div>
        <div class="todo">
          <RouterLink v-for="t in todo" :key="t.key" :to="t.to" :class="['todo-card', t.tone && `is-${t.tone}`]">
            <span class="todo-ic" aria-hidden="true"><component :is="t.icon" class="w-5 h-5" /></span>
            <div class="todo-body">
              <span class="todo-label">{{ t.label }}</span>
              <strong class="todo-val">
                <span v-if="summaryLoading" class="todo-skel" aria-hidden="true"></span>
                <template v-else>{{ t.value }}</template>
              </strong>
              <span class="todo-hint">{{ t.hint }}</span>
            </div>
            <ChevronRightIcon class="todo-go" />
          </RouterLink>
        </div>
      </section>

      <!-- Un panneau par pôle : chaque rubrique avec son état -->
      <section class="gz-section" aria-labelledby="poles-title">
        <div class="gz-section-head"><h2 id="poles-title" class="gz-section-title">Pôles</h2></div>
        <div class="poles">
          <article v-for="g in ADMIN_GROUPS" :key="g.key" :class="['gz-panel', 'pole', g.key]">
            <header class="gz-panel-head">
              <h3 class="gz-panel-title"><span class="pole-dot" aria-hidden="true"></span>{{ g.title }}</h3>
            </header>
            <RouterLink v-for="c in g.links" :key="c.to" :to="c.to" class="gz-row">
              <span class="pole-ic" aria-hidden="true"><component :is="c.icon" class="w-4 h-4" /></span>
              <span class="gz-row-main">
                <span class="gz-row-title">{{ c.label }}</span>
                <span class="gz-row-sub">{{ c.desc }}</span>
              </span>
              <span v-if="state(c.to)" :class="['gz-chip', `st-${state(c.to).tone || 'muted'}`]">{{ state(c.to).text }}</span>
              <ChevronRightIcon class="row-go" aria-hidden="true" />
            </RouterLink>
          </article>
        </div>
      </section>
    </div>
  </AppLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { CalendarDaysIcon, CalendarPlusIcon, ChevronRightIcon, FolderClockIcon, TrophyIcon, UserPlusIcon } from 'lucide-vue-next'
import AppLayout from '@/components/layout/AppLayout.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { useAPI } from '@/composables/useAPI'
import { useMembershipNotif } from '@/composables/useMembershipNotif'
import { ADMIN_GROUPS } from '@/composables/useNavigation'

const api = useAPI()
const { pendingCount } = useMembershipNotif()

const summaryLoading = ref(true)
const efootTournaments = ref([])
const tekkenTournaments = ref([])
const activeSeason = ref(null)
const lastDay = ref('')

// Chaque source est facultative : une erreur sur l'une n'empêche pas d'afficher les autres
async function loadSummary() {
  const [efoot, tekken, seasons, days] = await Promise.allSettled([
    api.get('/tournaments'),
    api.get('/tekken/tournaments'),
    api.get('/seasons'),
    api.get('/matchdays'),
  ])
  if (efoot.status === 'fulfilled') efootTournaments.value = efoot.value.data?.tournaments || []
  if (tekken.status === 'fulfilled') tekkenTournaments.value = tekken.value.data?.tournaments || []
  if (seasons.status === 'fulfilled') {
    const list = seasons.value.data?.seasons || []
    activeSeason.value = list.find((s) => !s.is_closed) || null
  }
  if (days.status === 'fulfilled') {
    const list = days.value.data?.days || []
    lastDay.value = list[list.length - 1] || ''
  }
  summaryLoading.value = false
}
onMounted(loadSummary)

const count = (list, status) => list.filter((t) => t.status === status).length
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`

function fmtDay(d) {
  if (!d) return ''
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
  } catch (_) { return d }
}

function cleanSeasonName(name) {
  return String(name || '').trim().replace(/^["'«\s]+|["'»\s]+$/g, '')
}

const todo = computed(() => {
  const liveE = count(efootTournaments.value, 'live'), liveT = count(tekkenTournaments.value, 'live')
  const draftE = count(efootTournaments.value, 'draft'), draftT = count(tekkenTournaments.value, 'draft')
  const live = liveE + liveT, drafts = draftE + draftT
  // Le lien mène au pôle qui a le plus de tournois en cours
  const tourTo = liveT > liveE || (!live && draftT > draftE) ? '/admin/tekken/tournois' : '/admin/tournois'
  return [
    {
      key: 'members', icon: UserPlusIcon, to: '/admin/utilisateurs', label: "Demandes d'adhésion",
      value: pendingCount.value || 'Aucune',
      hint: pendingCount.value ? 'À valider ou refuser' : 'Rien en attente',
      tone: pendingCount.value ? 'alert' : '',
    },
    {
      key: 'tournaments', icon: TrophyIcon, to: tourTo, label: 'Tournois en cours',
      value: live || 'Aucun',
      hint: [live ? `eFootball ${liveE} · Tekken ${liveT}` : '', drafts ? plural(drafts, 'brouillon', 'brouillons') : ''].filter(Boolean).join(' · ') || 'Aucun brouillon',
      tone: live ? 'live' : '',
    },
    {
      key: 'season', icon: FolderClockIcon, to: '/admin/saisons', label: 'Saison eFootball',
      value: activeSeason.value ? cleanSeasonName(activeSeason.value.name) : 'Aucune ouverte',
      hint: activeSeason.value ? 'Saison ouverte' : 'Crée une saison pour saisir des journées',
      tone: activeSeason.value ? '' : 'alert',
    },
    {
      key: 'day', icon: CalendarDaysIcon, to: '/admin/journees', label: 'Dernière journée',
      value: lastDay.value ? fmtDay(lastDay.value) : 'Aucune',
      hint: 'Saisir ou corriger',
    },
  ]
})

// État affiché à droite de chaque rubrique des pôles
function tourState(list) {
  const live = count(list, 'live'), drafts = count(list, 'draft')
  if (live) return { text: `${live} en cours`, tone: 'live' }
  if (drafts) return { text: plural(drafts, 'brouillon', 'brouillons'), tone: '' }
  return null
}
const states = computed(() => {
  if (summaryLoading.value) return {}
  return {
    '/admin/journees': lastDay.value ? { text: fmtDay(lastDay.value) } : null,
    '/admin/saisons': activeSeason.value ? { text: cleanSeasonName(activeSeason.value.name) } : { text: 'Aucune ouverte', tone: 'alert' },
    '/admin/tournois': tourState(efootTournaments.value),
    '/admin/tekken/tournois': tourState(tekkenTournaments.value),
    '/admin/utilisateurs': pendingCount.value ? { text: plural(pendingCount.value, 'demande', 'demandes'), tone: 'alert' } : null,
  }
})
const state = (to) => states.value[to] || null
</script>

<style scoped>
.console { max-width: none; }

/* À traiter */
.todo { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
.todo-card {
  display: flex; align-items: center; gap: .9rem; padding: 1rem 1.1rem;
  background: var(--panel); border: 1px solid var(--border-soft); border-radius: 16px;
  text-decoration: none; color: var(--text); transition: border-color .15s, background .15s;
}
.todo-card:hover { border-color: rgba(var(--accent-rgb), .45); }
.todo-ic {
  width: 2.5rem; height: 2.5rem; flex: none; border-radius: 12px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--accent-l); background: rgba(var(--accent-rgb), .14);
}
.todo-card.is-alert { border-color: color-mix(in srgb, var(--red) 50%, transparent); background: color-mix(in srgb, var(--red) 7%, var(--panel)); }
.todo-card.is-alert .todo-ic { color: var(--red); background: color-mix(in srgb, var(--red) 14%, transparent); }
.todo-card.is-live .todo-ic { color: var(--green); background: color-mix(in srgb, var(--green) 14%, transparent); }
.todo-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.todo-label { font-size: .78rem; font-weight: 600; color: var(--muted); }
.todo-val { font-family: var(--font-title); font-size: 1.5rem; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-hint { font-size: .8rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-go { width: 1rem; height: 1rem; flex: none; color: var(--muted); }
.todo-skel { display: inline-block; width: 4rem; height: 1.1rem; border-radius: 6px; background: color-mix(in srgb, var(--muted) 25%, transparent); animation: skel 1.2s ease-in-out infinite; vertical-align: middle; }
@keyframes skel { 50% { opacity: .45 } }
@media (prefers-reduced-motion: reduce) { .todo-skel { animation: none; } }

/* Pôles */
.poles { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); align-items: start; }
.pole.efoot { --pole: #3b82f6; }
.pole.tekken { --pole: #ff5a2c; }
.pole.club { --pole: var(--muted); }
.pole .gz-panel-title { display: flex; align-items: center; gap: .55rem; }
.pole-dot { width: .6rem; height: .6rem; border-radius: 50%; background: var(--pole); }
.pole-ic {
  width: 2.1rem; height: 2.1rem; flex: none; border-radius: 10px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--pole); background: color-mix(in srgb, var(--pole) 14%, transparent);
}
.row-go { width: .95rem; height: .95rem; flex: none; color: var(--muted); }
.st-muted { background: color-mix(in srgb, var(--muted) 14%, transparent); color: var(--text); }
.st-live { background: color-mix(in srgb, var(--green) 16%, transparent); color: var(--green); }
.st-alert { background: color-mix(in srgb, var(--red) 16%, transparent); color: color-mix(in srgb, var(--red) 75%, var(--text)); }

/* Mobile : deux colonnes compactes pour garder tout visible */
@media (max-width: 639px) {
  .todo { grid-template-columns: 1fr 1fr; gap: .5rem; }
  .todo-card { flex-direction: column; align-items: flex-start; gap: .4rem; padding: .75rem; }
  .todo-go, .todo-hint { display: none; }
  .todo-ic { width: 2rem; height: 2rem; border-radius: 10px; }
  .todo-val { font-size: 1.15rem; }
  .todo-label { font-size: .7rem; }
  .poles { grid-template-columns: 1fr; }
  .gz-row-sub { display: none; }
}
</style>
