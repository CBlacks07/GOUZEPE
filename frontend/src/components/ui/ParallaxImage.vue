<template>
  <!-- Image qui glisse un peu plus lentement que la page (profondeur) tant que la carte traverse l'écran -->
  <div ref="wrap" class="px-wrap">
    <m.img class="px-img" :src="src" :alt="alt" loading="lazy" :style="{ y, scale: 1.14 }" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { m, useScroll, useTransform, useReducedMotion } from 'motion-v'

defineProps({ src: { type: String, required: true }, alt: { type: String, default: '' } })

const wrap = ref(null)
const reduce = useReducedMotion()
const { scrollYProgress } = useScroll({ target: wrap, offset: ['start end', 'end start'] })
const y = useTransform(scrollYProgress, [0, 1], reduce.value ? ['0%', '0%'] : ['-7%', '7%'])
</script>

<style scoped>
.px-wrap { overflow: hidden; width: 100%; height: clamp(220px, 28vw, 380px); background: #0a1428; }
.px-img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center; }
</style>
