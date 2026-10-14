<template>
  <header class="pnav">
    <div class="fx-progress" aria-hidden="true"></div>
    <div class="pnav-inner">
      <RouterLink to="/" class="brand" @click="mobileOpen = false">
        <img class="brand-logo" :src="logo" alt="logo" />
        <span class="brand-text">{{ brand.name }}<span class="brand-sub">{{ brand.tagline }}</span></span>
      </RouterLink>

      <nav ref="navEl" class="pnav-links">
        <RouterLink v-for="l in LINKS" :key="l.to" :to="l.to" :class="{ on: isOn(l.to) }">{{ l.label }}</RouterLink>
        <!-- Trait sous le lien actif : chaque page recrée la navigation, donc il repart de la position de la page précédente -->
        <m.span v-if="pill" :key="'pill'" class="pnav-ul" aria-hidden="true"
                :initial="{ x: pill.from.x, width: pill.from.w }" :animate="{ x: pill.to.x, width: pill.to.w }"
                :transition="{ type: 'spring', stiffness: 380, damping: 32 }" />
      </nav>

      <div class="pnav-right">
        <div class="game-switch" role="tablist" aria-label="Choix du jeu">
          <button :class="['gs-btn', { active: game.isEfoot }]" @click="pick('efoot')">eFoot</button>
          <button :class="['gs-btn', { active: game.isTekken }]" @click="pick('tekken')">Tekken</button>
        </div>
        <template v-if="auth.isValid">
          <RouterLink v-if="auth.isAdmin" to="/admin" class="btn btn-login">Admin</RouterLink>
          <RouterLink to="/profil" class="btn-primary btn-join">Mon espace</RouterLink>
        </template>
        <template v-else>
          <RouterLink to="/login" class="btn btn-login">Connexion</RouterLink>
          <RouterLink to="/inscription" class="btn-primary btn-join">Rejoindre</RouterLink>
        </template>
        <button class="pnav-burger" :class="{ on: mobileOpen }" @click="mobileOpen = !mobileOpen"
                :aria-expanded="mobileOpen" aria-label="Menu">
          <MenuIcon v-if="!mobileOpen" class="w-5 h-5" />
          <XIcon v-else class="w-5 h-5" />
        </button>
      </div>
    </div>

    <!-- Menu mobile -->
    <Transition enter-active-class="animate-fade-in-down animate-duration-fast" leave-active-class="animate-fade-out animate-duration-faster">
      <div v-if="mobileOpen" class="pnav-mobile">
        <RouterLink v-for="l in LINKS" :key="l.to" :to="l.to" :class="{ on: isOn(l.to) }" @click="mobileOpen = false">{{ l.label }}</RouterLink>
        <div class="pnav-mobile-sep"></div>
        <template v-if="auth.isValid">
          <RouterLink to="/profil" @click="mobileOpen = false">Mon espace</RouterLink>
          <RouterLink v-if="auth.isAdmin" to="/admin" @click="mobileOpen = false">Admin</RouterLink>
        </template>
        <RouterLink v-else to="/login" @click="mobileOpen = false">Connexion</RouterLink>
        <div class="pnav-mobile-sep pnav-mobile-sep--switch"></div>
        <div class="game-switch game-switch--mobile" role="tablist" aria-label="Choix du jeu">
          <button :class="['gs-btn', { active: game.isEfoot }]" @click="pick('efoot')">eFoot</button>
          <button :class="['gs-btn', { active: game.isTekken }]" @click="pick('tekken')">Tekken</button>
        </div>
      </div>
    </Transition>
  </header>
</template>

<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { MenuIcon, XIcon } from 'lucide-vue-next'
import { useGameStore } from '@/stores/game'
import { useAuthStore } from '@/stores/auth'
import { useSiteSettings } from '@/stores/siteSettings'
import { mediaUrl } from '@/composables/useAPI'
import { m } from 'motion-v'

// Dernière position du trait, gardée entre deux pages (le composant est recréé à chaque navigation)
let lastPill = null

const LINKS = [
  { to: '/',           label: 'Accueil' },
  { to: '/efootball',  label: 'eFootball' },
  { to: '/tekken',     label: 'Tekken' },
  { to: '/classements', label: 'Classements' },
  { to: '/palmares',   label: 'Palmarès' },
  { to: '/records',    label: 'Records' },
  { to: '/membres',    label: 'Membres' },
]

const game = useGameStore()
const auth = useAuthStore()
const router = useRouter()
const site = useSiteSettings()

const brand = computed(() => site.settings.brand)
const logo = computed(() => mediaUrl(site.settings.brand.logo))

// Lien actif : « / » seulement en exact, les autres aussi pour leurs sous-pages
const isOn = (to) => {
  const p = router.currentRoute.value.path
  return to === '/' ? p === '/' : p === to || p.startsWith(to + '/')
}

const navEl = ref(null)
const pill = ref(null)
function placePill() {
  const a = navEl.value?.querySelector('a.on')
  if (!a || !a.offsetWidth) { pill.value = null; return }   // menu masqué (mobile) ou aucun lien actif
  const to = { x: a.offsetLeft, w: a.offsetWidth }
  pill.value = { from: lastPill || to, to }
  lastPill = to
}

const mobileOpen = ref(false)
watch(() => router.currentRoute.value.fullPath, () => { mobileOpen.value = false })

function onKey(e) { if (e.key === 'Escape') mobileOpen.value = false }
onMounted(() => {
  window.addEventListener('keydown', onKey)
  placePill()
  document.fonts?.ready.then(placePill)   // les polices changent la largeur des liens
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

function pick(g) {
  game.set(g)
  router.push(g === 'tekken' ? '/tekken' : '/efootball')
  mobileOpen.value = false
}
</script>

<style scoped>
.pnav {
  position: sticky; top: 0; z-index: 50;
  background: color-mix(in srgb, var(--bg) 80%, transparent);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border);
}
.pnav-inner {
  max-width: none; height: 4rem;
  display: flex; align-items: center; gap: 1.25rem; padding: 0 clamp(1.25rem, 4vw, 4rem);
}
.brand { display: inline-flex; align-items: center; gap: .55rem; text-decoration: none; color: var(--text); font-family: var(--font-title); }
.brand-logo { width: 34px; height: 34px; border-radius: 8px; object-fit: cover; flex: none; }
.brand-text { display: flex; flex-direction: column; line-height: 1; font-weight: 700; letter-spacing: .06em; }
.brand-sub { font-size: .58rem; color: var(--muted); letter-spacing: .22em; margin-top: 2px; }

.pnav-links { display: none; position: relative; gap: 1.4rem; margin-left: 1rem; }
.pnav-links a { position: relative; padding: .3rem 0; color: var(--muted); text-decoration: none; font-size: .9rem; font-weight: 600; font-family: var(--font-title); letter-spacing: .03em; transition: color .15s; }
.pnav-links a::after { content: ''; position: absolute; left: 0; right: 0; bottom: -.2rem; height: 2px; border-radius: 2px; background: var(--accent); transform: scaleX(0); transform-origin: left; transition: transform .2s ease; }
.pnav-links a:hover, .pnav-links a.on { color: var(--accent-l); }
.pnav-links a:hover::after { transform: scaleX(1); }
.pnav-links a.on::after { display: none; }
.pnav-ul { position: absolute; left: 0; bottom: -.2rem; width: 0; pointer-events: none; height: 2px; border-radius: 2px; background: var(--accent); }
.pnav-links a:focus-visible, .gs-btn:focus-visible, .pnav-burger:focus-visible { outline: 2px solid var(--accent-l); outline-offset: 3px; border-radius: 6px; }
@media (prefers-reduced-motion: reduce) { .pnav-links a::after { transition: none; } }

.pnav-right { display: flex; align-items: center; gap: .6rem; margin-left: auto; }
.game-switch { display: inline-flex; padding: 3px; border-radius: 999px; border: 1px solid var(--border); background: color-mix(in srgb, var(--card) 70%, transparent); }
.gs-btn { padding: .28rem .8rem; border: none; background: transparent; color: var(--muted); font-size: .8rem; font-weight: 700; font-family: var(--font-title); letter-spacing: .04em; border-radius: 999px; cursor: pointer; transition: all .18s; }
.gs-btn.active { background: var(--accent); color: #fff; box-shadow: 0 3px 12px rgba(var(--accent-rgb), .35); }
.btn-login { display: none; }
.btn-join { font-family: var(--font-title); letter-spacing: .03em; }

.pnav-burger {
  display: inline-flex; align-items: center; justify-content: center;
  width: 2.2rem; height: 2.2rem; border-radius: 9px;
  border: 1px solid var(--border); background: color-mix(in srgb, var(--card) 70%, transparent);
  color: var(--text); cursor: pointer; flex: none;
}
.pnav-burger.on { color: var(--accent-l); border-color: color-mix(in srgb, var(--accent) 45%, var(--border)); }

.pnav-mobile {
  display: flex; flex-direction: column;
  padding: .6rem clamp(1.25rem, 4vw, 4rem) 1rem;
  border-top: 1px solid var(--border);
  background: color-mix(in srgb, var(--bg) 96%, transparent);
  backdrop-filter: blur(14px);
}
.pnav-mobile a {
  padding: .7rem .3rem; color: var(--muted); text-decoration: none;
  font-size: .95rem; font-weight: 600; font-family: var(--font-title); letter-spacing: .03em;
  border-bottom: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
}
.pnav-mobile a:last-child { border-bottom: none; }
.pnav-mobile a.on { color: var(--accent-l); }
.pnav-mobile-sep { height: 1px; background: var(--border); margin: .3rem 0; }
.pnav-mobile-sep--switch { display: none; }
.game-switch--mobile { display: none; align-self: flex-start; margin-top: .2rem; }


/* Très petits écrans : le header (logo + switch + Rejoindre + burger) peut déborder.
   On masque le sélecteur de jeu dans l'en-tête (dupliqué dans le menu mobile) et on
   resserre les espacements pour garantir que tout tienne sans débordement horizontal. */
@media (max-width: 480px) {
  .pnav-inner { gap: .6rem; padding: 0 .9rem; }
  .pnav-right { gap: .4rem; }
  .game-switch { display: none; }
  .game-switch--mobile { display: inline-flex; }
  .pnav-mobile-sep--switch { display: block; }
  .brand-sub { display: none; }
}

/* Tous les liens + sélecteur de jeu + Connexion + Rejoindre demandent ~1075 px : en dessous,
   c'est le menu burger (à 960 px le bouton « Rejoindre » sortait de l'écran). */
@media (min-width: 1120px) {
  .pnav-links { display: flex; }
  .btn-login { display: inline-flex; }
  .pnav-burger { display: none; }
  .pnav-mobile { display: none; }
}
</style>
