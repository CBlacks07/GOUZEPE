<template>
  <AppLayout season-label="Administration">
    <div class="page-wrap console">
      <div class="mb-5">
        <h1 class="title">Tableau de bord</h1>
        <p class="sub">Gère les deux pôles du club et les réglages communs.</p>
      </div>

      <!-- Ce qui demande une action, avant les raccourcis -->
      <section class="todo" aria-label="À traiter">
        <RouterLink v-for="t in todo" :key="t.key" :to="t.to" :class="['todo-card', t.tone && `is-${t.tone}`]">
          <component :is="t.icon" class="todo-ic" />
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
      </section>

      <section v-for="g in ADMIN_GROUPS" :key="g.key" class="grp">
        <div :class="['grp-head', g.key]"><span class="dot"></span> {{ g.title }}</div>
        <div class="cards">
          <RouterLink v-for="c in g.links" :key="c.to" :to="c.to" class="ac">
            <component :is="c.icon" class="ac-ic" />
            <div>
              <strong>{{ c.label }}
                <span v-if="c.badge === 'membership' && pendingCount > 0" class="badge-count">{{ pendingCount > 9 ? '9+' : pendingCount }}</span>
              </strong>
              <span>{{ c.desc }}</span>
            </div>
          </RouterLink>
        </div>
      </section>
    </div>
  </AppLayout>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { CalendarDaysIcon, ChevronRightIcon, FolderClockIcon, TrophyIcon, UserPlusIcon } from 'lucide-vue-next'
import AppLayout from '@/components/layout/AppLayout.vue'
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
      hint: 'Saisir ou corriger une journée',
    },
  ]
})
</script>

<style scoped>
.console { max-width: none; }
.title { font-family: var(--font-title); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; font-size: 1.5rem; }
.sub { color: var(--muted); margin-top: .25rem; }

.todo { display: grid; gap: .5rem; grid-template-columns: 1fr 1fr; margin-bottom: 1.5rem; }
.todo-card {
  display: flex; align-items: center; gap: .75rem; padding: .8rem .9rem;
  background: var(--panel); border: 1px solid var(--border); border-radius: 14px;
  text-decoration: none; color: var(--text); transition: border-color .15s, transform .15s;
}
.todo-card:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
.todo-card.is-alert { border-color: color-mix(in srgb, var(--red) 55%, var(--border)); background: color-mix(in srgb, var(--red) 8%, var(--panel)); }
.todo-card.is-live { border-color: color-mix(in srgb, var(--green, #22c55e) 50%, var(--border)); }
.todo-ic { width: 1.4rem; height: 1.4rem; flex: none; color: var(--accent); }
.todo-card.is-alert .todo-ic { color: var(--red); }
.todo-card.is-live .todo-ic { color: var(--green, #22c55e); }
.todo-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.todo-label { font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.todo-val { font-family: var(--font-title); font-size: 1.35rem; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-hint { font-size: .8rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.todo-go { width: 1rem; height: 1rem; flex: none; color: var(--muted); }
.todo-skel { display: inline-block; width: 4rem; height: 1.1rem; border-radius: 6px; background: color-mix(in srgb, var(--muted) 25%, transparent); animation: skel 1.2s ease-in-out infinite; vertical-align: middle; }
@keyframes skel { 50% { opacity: .45 } }
@media (prefers-reduced-motion: reduce) { .todo-skel { animation: none; } }
/* Mobile : deux colonnes compactes pour garder les raccourcis visibles */
@media (max-width: 639px) {
  .todo-card { flex-direction: column; align-items: flex-start; gap: .35rem; padding: .65rem .7rem; }
  .todo-go, .todo-hint { display: none; }
  .todo-val { font-size: 1.1rem; }
  .todo-label { font-size: .65rem; }
}

.grp { margin-bottom: 1rem; }
.grp-head { display: flex; align-items: center; gap: .6rem; font-family: var(--font-title); font-weight: 700; text-transform: uppercase; letter-spacing: .06em; font-size: .95rem; margin-bottom: .5rem; }
.grp-head .dot { width: .7rem; height: .7rem; border-radius: 50%; }
.grp-head.efoot .dot { background: #3b82f6; }
.grp-head.tekken .dot { background: #ff5a2c; }
.grp-head.club .dot { background: var(--muted); }

.cards { display: grid; gap: .5rem; grid-template-columns: 1fr; }
.ac { display: flex; align-items: center; gap: .7rem; padding: .6rem .8rem; background: var(--card); border: 1px solid var(--border); border-radius: 14px; text-decoration: none; color: var(--text); transition: transform .15s, border-color .15s; }
.ac:hover { transform: translateY(-2px); border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }
.ac-ic { width: 1.5rem; height: 1.5rem; color: var(--accent); flex: none; }
.ac strong { display: block; font-weight: 600; }
.ac span { display: block; font-size: .82rem; color: var(--muted); }

.soon-tag { font-size: .62rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--accent-l); border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent); padding: .05rem .4rem; border-radius: 999px; margin-left: .35rem; vertical-align: middle; }
.badge-count { display: inline-grid; place-items: center; min-width: 1.1rem; height: 1.1rem; padding: 0 .25rem; border-radius: 999px; background: var(--red); color: #fff; font-size: .7rem; font-weight: 700; margin-left: .35rem; }

@media (min-width: 640px) { .cards { grid-template-columns: 1fr 1fr; } }
@media (min-width: 1000px) { .cards, .todo { grid-template-columns: repeat(4, 1fr); } }
</style>
