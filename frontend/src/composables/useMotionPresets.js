// Réglages Motion partagés : on les réutilise partout pour garder un mouvement cohérent sur tout le site.
//   <m.div v-bind="fadeUp" />   |   <m.div v-bind="fadeUp" :transition="stagger(i)" />   (import { m } from 'motion-v')
export const spring = { type: 'spring', stiffness: 260, damping: 28 }
export const ease = { duration: 0.35, ease: [0.22, 1, 0.36, 1] }

// Retard progressif pour les listes (i = index de l'élément)
export const stagger = (i, step = 0.05, max = 0.6) => ({ ...ease, delay: Math.min(i * step, max) })

// Apparition simple (montée + fondu), déclenchée à l'affichage
export const fadeUp = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: ease,
}

// Apparition au défilement : se joue une fois, avec une courbe douce (et non liée à la position, comme l'ancien .reveal-scroll CSS)
export const easeScroll = { duration: 0.75, ease: [0.22, 1, 0.36, 1] }
const inView = { once: true, amount: 0.2, margin: '0px 0px -6% 0px' }
const revealFrom = (x, y) => ({
  initial: { opacity: 0, x, y },
  whileInView: { opacity: 1, x: 0, y: 0 },
  inViewOptions: inView,
  transition: easeScroll,
})
export const revealOnScroll = revealFrom(0, 28)   // montée + fondu
export const revealLeft = revealFrom(-70, 0)      // arrive de la gauche
export const revealRight = revealFrom(70, 0)      // arrive de la droite

// Retard progressif pour une grille qui défile (i = position dans la rangée)
export const staggerScroll = (i, step = 0.09) => ({ ...easeScroll, delay: Math.min(i * step, 0.45) })

// Ligne de liste : apparition quand elle entre à l'écran (et pas dès le chargement de la page)
export const rowReveal = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  inViewOptions: { once: true, amount: 0.3 },
  transition: ease,
}

// Interactions des boutons / cartes cliquables
export const press = { whileHover: { y: -2 }, whilePress: { scale: 0.97 } }
