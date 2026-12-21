<template>
  <header class="gz-page-head ph">
    <div class="ph-text">
      <p v-if="kicker" class="ph-kicker">{{ kicker }}</p>
      <h1 class="gz-page-title">{{ title }}</h1>
      <p v-if="sub || $slots.sub" class="gz-page-sub"><slot name="sub">{{ sub }}</slot></p>
    </div>
    <div v-if="$slots.default" class="gz-actions ph-actions"><slot /></div>
  </header>
</template>

<script setup>
// En-tête commun des pages : surtitre (jeu ou rubrique), titre, phrase d'aide, actions à droite.
defineProps({
  title: { type: String, required: true },
  kicker: { type: String, default: '' },
  sub: { type: String, default: '' },
})
</script>

<style scoped>
.ph { margin-bottom: 1.5rem; }
.ph-text { min-width: 0; }
.ph-kicker {
  margin: 0 0 .3rem; font-size: .75rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase;
  color: var(--accent-l);
}
.ph .gz-page-sub { max-width: 46rem; }
:root.light .ph-kicker { color: var(--accent); }
@media (max-width: 640px) {
  .ph { margin-bottom: 1.1rem; }
  .ph-actions { width: 100%; }
}
</style>
