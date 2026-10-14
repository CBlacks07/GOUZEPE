<template>
  <!-- Barre d'onglets du bas (mobile / tablette) : les 5 pages du jeu en cours, à portée de pouce.
       Elle se range quand on descend dans la page et revient dès qu'on remonte. -->
  <m.nav class="tabbar" aria-label="Navigation rapide"
         :animate="{ y: hidden ? '115%' : '0%' }" :transition="{ type: 'spring', stiffness: 420, damping: 38 }">
    <div ref="trackEl" class="tabbar-track">
      <RouterLink v-for="l in links" :key="l.to" :to="l.to" class="tab" :class="{ on: active?.to === l.to }">
        <component :is="l.icon" class="tab-ic" />
        <span class="tab-label">{{ l.label }}</span>
      </RouterLink>
      <!-- Trait actif : la barre est recréée à chaque page, il repart de la position de la page précédente -->
      <m.span v-if="pill" class="tab-pill" aria-hidden="true"
              :initial="{ x: pill.from.x, width: pill.from.w }" :animate="{ x: pill.to.x, width: pill.to.w }"
              :transition="{ type: 'spring', stiffness: 400, damping: 34 }" />
    </div>
  </m.nav>
</template>

<script setup>
import { computed, ref, onMounted, onActivated, onDeactivated, onBeforeUnmount, nextTick, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { m } from 'motion-v'
import { EFOOT_LINKS, TEKKEN_LINKS, bestMatch, useMemberNav } from '@/composables/useNavigation'

const props = defineProps({ pole: { type: String, default: 'efoot' } })

const route = useRoute()
const { showEfoot, showTekken } = useMemberNav()

// Un seul jeu : ses liens. Les deux : ceux du pôle de la page courante.
const links = computed(() => {
  if (showEfoot.value && !showTekken.value) return EFOOT_LINKS
  if (showTekken.value && !showEfoot.value) return TEKKEN_LINKS
  return props.pole === 'tekken' ? TEKKEN_LINKS : EFOOT_LINKS
})
const active = computed(() => bestMatch(route.path, links.value))

// ── Trait actif ──
let lastPill = null   // gardé entre deux pages
const trackEl = ref(null)
const pill = ref(null)
function placePill() {
  const a = trackEl.value?.querySelector('a.on')
  if (!a || !a.offsetWidth) { pill.value = null; return }
  const inset = 14                                         // le trait est plus étroit que l'onglet
  const to = { x: a.offsetLeft + inset, w: Math.max(a.offsetWidth - inset * 2, 12) }
  pill.value = { from: lastPill || to, to }
  lastPill = to
}

// ── Masquage au défilement ──
const hidden = ref(false)
let lastY = 0
function onScroll() {
  const y = window.scrollY
  const nearEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 80
  if (y < 80 || nearEnd) hidden.value = false
  // Saut brusque (retour en arrière, restauration du défilement, ancre) : ce n'est pas un geste de l'utilisateur
  else if (Math.abs(y - lastY) > 300) { /* on garde l'état actuel */ }
  else if (y > lastY + 8) hidden.value = true
  else if (y < lastY - 8) hidden.value = false
  lastY = y
}

// La barre occupe ~4rem : les éléments flottants (retour en haut) se décalent via cette variable
function setOffset(on) {
  const root = document.documentElement.style
  if (on) root.setProperty('--tabbar-h', '4rem')
  else root.removeProperty('--tabbar-h')
}

onMounted(() => {
  placePill()
  setOffset(true)
  lastY = window.scrollY
  window.addEventListener('scroll', onScroll, { passive: true })
})
onActivated(() => { setOffset(true); nextTick(placePill) })    // pages gardées en cache (KeepAlive)
onDeactivated(() => setOffset(false))
onBeforeUnmount(() => { setOffset(false); window.removeEventListener('scroll', onScroll) })
watch(() => route.path, () => nextTick(placePill))
</script>

<style scoped>
.tabbar {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 40;
  padding-bottom: env(safe-area-inset-bottom);
  background: color-mix(in srgb, var(--panel) 90%, transparent);
  backdrop-filter: blur(16px);
  border-top: 1px solid var(--border);
}
.tabbar-track { position: relative; display: flex; max-width: 34rem; margin: 0 auto; }
.tab {
  flex: 1; min-width: 0; min-height: 4rem; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .2rem;
  color: var(--muted); text-decoration: none; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  transition: color .15s;
}
.tab-ic { width: 1.35rem; height: 1.35rem; }
.tab-label { font-size: .64rem; font-weight: 700; letter-spacing: .03em; line-height: 1; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tab.on { color: var(--accent-l); }
.tab:active { color: var(--text); }
.tab-pill { position: absolute; top: 0; left: 0; width: 0; height: 3px; border-radius: 0 0 3px 3px; background: var(--accent); pointer-events: none; }
@media (min-width: 1024px) { .tabbar { display: none; } }
@media (prefers-reduced-motion: reduce) { .tab { transition: none; } }
</style>
