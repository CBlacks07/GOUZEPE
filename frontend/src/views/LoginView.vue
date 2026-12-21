<template>
  <div class="auth">

    <!-- ── Panneau marque (gauche) ── -->
    <aside class="auth-brand">
      <div class="auth-brand-bg" aria-hidden="true"></div>
      <div class="auth-brand-content">
        <RouterLink to="/" class="brand">
          <img class="brand-logo" src="/assets/icons/apple-touch-icon.png" alt="GOUZEPE" />
          <span class="brand-text">GOUZEPE<span class="brand-sub">GAMING CLUB</span></span>
        </RouterLink>

        <h1 class="brand-title">Entre dans<br/>l'arène.</h1>
        <p class="brand-lead">
          La communauté compétitive <strong>eFootball</strong> &amp; <strong>Tekken</strong>.
          Connecte-toi pour accéder à ton espace.
        </p>

        <ul class="brand-feats">
          <li><CheckIcon class="w-4 h-4" /> Journées, saisons &amp; classements</li>
          <li><CheckIcon class="w-4 h-4" /> Tournois &amp; duels classés</li>
          <li><CheckIcon class="w-4 h-4" /> Ton profil &amp; ton palmarès</li>
        </ul>
      </div>
    </aside>

    <!-- ── Formulaire (droite) ── -->
    <main class="auth-main">
      <div class="auth-card">
        <div class="auth-top">
          <RouterLink to="/" class="auth-back"><ArrowLeftIcon class="w-4 h-4" /> Accueil</RouterLink>
          <button
            type="button"
            class="icon-btn"
            :title="theme.mode === 'dark' ? 'Mode clair' : 'Mode sombre'"
            :aria-label="theme.mode === 'dark' ? 'Activer le mode clair' : 'Activer le mode sombre'"
            @click="theme.toggle()"
          >
            <SunIcon v-if="theme.mode === 'dark'" class="w-4 h-4" />
            <MoonIcon v-else class="w-4 h-4" />
          </button>
        </div>

        <!-- Marque compacte (mobile uniquement, le panneau latéral étant masqué) -->
        <div class="auth-mobi-brand">
          <img src="/assets/icons/apple-touch-icon.png" alt="GOUZEPE" />
          <div><strong>GOUZEPE</strong><span>GAMING CLUB</span></div>
        </div>

        <form class="auth-form" @submit.prevent="submit">
          <h2 class="auth-h2">Connexion</h2>
          <p class="auth-hint">Ravi de te revoir. Entre tes identifiants.</p>

          <p v-if="notice" class="notice" role="status">
            <InfoIcon class="w-4 h-4" /> <span>{{ notice }}</span>
          </p>

          <label class="label" for="email">Email ou identifiant</label>
          <input
            id="email"
            ref="emailInput"
            v-model="form.email"
            :class="['input', fieldError === 'email' && 'input-error']"
            :aria-invalid="fieldError === 'email'"
            aria-describedby="login-msg"
            :disabled="loading"
            type="text"
            inputmode="email"
            autocapitalize="none"
            spellcheck="false"
            placeholder="ton@email.com ou identifiant"
            autocomplete="username"
          />

          <label class="label mt" for="password">Mot de passe</label>
          <div class="field">
            <input
              id="password"
              ref="passwordInput"
              v-model="form.password"
              :class="['input', fieldError === 'password' && 'input-error']"
              :aria-invalid="fieldError === 'password'"
              aria-describedby="login-msg"
              :disabled="loading"
              :type="showPwd ? 'text' : 'password'"
              placeholder="Ton mot de passe"
              autocomplete="current-password"
              @keyup="checkCaps"
              @keydown="checkCaps"
              @blur="capsOn = false"
            />
            <button
              type="button"
              class="field-btn"
              :title="showPwd ? 'Masquer' : 'Afficher'"
              :aria-label="showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
              :aria-pressed="showPwd"
              @click="showPwd = !showPwd"
            >
              <EyeOffIcon v-if="showPwd" class="w-4 h-4" />
              <EyeIcon v-else class="w-4 h-4" />
            </button>
          </div>

          <p v-if="capsOn" class="caps"><ArrowBigUpIcon class="w-4 h-4" /> Majuscules activées</p>

          <p id="login-msg" class="msg" :class="error ? 'error' : 'muted'" :role="error ? 'alert' : 'status'">{{ error || bootMessage }}</p>

          <button type="submit" class="btn-primary auth-submit" :disabled="loading">
            <Loader2Icon v-if="loading" class="w-4 h-4 animate-spin" />
            <span>{{ loading ? 'Connexion…' : 'Se connecter' }}</span>
          </button>

          <div class="auth-meta">
            <span class="muted">Mot de passe oublié ? Demande à un administrateur.</span>
            <RouterLink to="/inscription" class="auth-link">Pas encore membre ?</RouterLink>
          </div>
          <p class="auth-foot">Connexion valable 24 h. Te connecter ici ferme ta session sur tes autres appareils.</p>
        </form>
      </div>
    </main>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowBigUpIcon, ArrowLeftIcon, CheckIcon, EyeIcon, EyeOffIcon, InfoIcon, Loader2Icon, MoonIcon, SunIcon } from 'lucide-vue-next'
import { safeRedirect } from '@/router'
import { useAPI } from '@/composables/useAPI'
import { useAuthStore } from '@/stores/auth'
import { useThemeStore } from '@/stores/theme'

const auth = useAuthStore()
const theme = useThemeStore()
const router = useRouter()
const route = useRoute()
const api = useAPI()

const LAST_LOGIN_KEY = 'efoot.lastLogin'

const form = ref({ email: localStorage.getItem(LAST_LOGIN_KEY) || '', password: '' })
const showPwd = ref(false)
const loading = ref(false)
const error = ref('')
const fieldError = ref('')
const bootMessage = ref('')
const capsOn = ref(false)
const emailInput = ref(null)
const passwordInput = ref(null)

// Bandeau d'information selon la raison de l'arrivée sur la page
const notice = route.query.expired
  ? 'Ta session a expiré. Reconnecte-toi pour reprendre où tu en étais.'
  : route.query.redirect
    ? 'Connecte-toi pour accéder à cette page.'
    : ''

// Après connexion : la page demandée au départ, sinon l'espace de l'utilisateur
function destination() {
  return safeRedirect(route.query.redirect) || (auth.isAdmin ? '/admin' : '/profil')
}

function checkCaps(e) {
  if (typeof e.getModifierState === 'function') capsOn.value = e.getModifierState('CapsLock')
}

function focusField(name) {
  nextTick(() => (name === 'password' ? passwordInput : emailInput).value?.focus())
}

// Message lisible selon la cause de l'échec (serveur injoignable, trop d'essais, identifiants faux)
function loginErrorMessage(e) {
  const status = e.response?.status
  const apiMsg = e.response?.data?.error || e.response?.data?.message
  if (!e.response) return 'Serveur injoignable. Vérifie ta connexion internet puis réessaie.'
  if (status === 429) return apiMsg || 'Trop de tentatives. Réessaie dans quelques minutes.'
  if (status === 401 || status === 400) return 'Identifiant ou mot de passe incorrect.'
  return apiMsg || 'Connexion impossible pour le moment. Réessaie dans un instant.'
}

function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase()
  if (!email) return ''
  if (email.includes('@')) return email
  return `${email}@gz.local`
}

async function validateExistingSession() {
  const token = localStorage.getItem('efoot.token') || ''
  const expAt = Number(localStorage.getItem('efoot.expAt') || 0)
  if (!token || !expAt || Date.now() >= expAt) return false

  bootMessage.value = 'Vérification de ta session…'
  const ok = await auth.hydrateFromServer()
  if (!ok) {
    bootMessage.value = ''
    return false
  }

  await router.replace(destination())
  return true
}

async function submit() {
  error.value = ''
  fieldError.value = ''
  bootMessage.value = ''

  const email = normalizeEmail(form.value.email)
  const password = String(form.value.password || '')
  if (!email) {
    error.value = 'Entre ton email ou ton identifiant.'
    fieldError.value = 'email'
    focusField('email')
    return
  }
  if (!password) {
    error.value = 'Entre ton mot de passe.'
    fieldError.value = 'password'
    focusField('password')
    return
  }

  loading.value = true
  try {
    const { data } = await api.post('/auth/login', { email, password })
    auth.login(data)
    localStorage.setItem(LAST_LOGIN_KEY, String(form.value.email || '').trim())
    await auth.hydrateFromServer(true)
    bootMessage.value = 'Connexion réussie, ouverture de ton espace…'
    await router.replace(destination())
  } catch (e) {
    error.value = loginErrorMessage(e)
    if (e.response?.status === 401) {
      // L'identifiant est sans doute bon : on vide le mot de passe et on y replace le curseur
      form.value.password = ''
      fieldError.value = 'password'
      focusField('password')
    }
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  theme.apply()
  if (await validateExistingSession()) return
  // Curseur directement dans le premier champ utile
  focusField(form.value.email ? 'password' : 'email')
})
</script>

<style scoped>
.auth {
  min-height: 100dvh;
  display: grid;
  grid-template-columns: 1fr;
}

/* ── Panneau marque ── */
.auth-brand {
  position: relative;
  display: none;
  overflow: hidden;
  color: var(--text);
}
.auth-brand-bg {
  position: absolute; inset: 0;
  background:
    radial-gradient(60vw 60vh at 25% 15%, rgba(var(--accent-rgb), .35), transparent 60%),
    linear-gradient(160deg, var(--panel), var(--bg));
}
.auth-brand-bg::after {
  content: ''; position: absolute; inset: 0;
  background-image:
    linear-gradient(rgba(var(--accent-rgb), .08) 1px, transparent 1px),
    linear-gradient(90deg, rgba(var(--accent-rgb), .08) 1px, transparent 1px);
  background-size: 44px 44px;
  mask-image: radial-gradient(70% 70% at 30% 30%, #000, transparent 75%);
}
.auth-brand-content {
  position: relative; z-index: 1;
  display: flex; flex-direction: column;
  height: 100%; padding: 3rem 3.5rem;
}
.brand { display: inline-flex; align-items: center; gap: .6rem; text-decoration: none; color: var(--text); }
.brand-mark { color: var(--accent); font-size: 1.5rem; line-height: 1; }
.brand-logo { width: 40px; height: 40px; border-radius: 9px; object-fit: cover; flex: none; }
.brand-text { display: flex; flex-direction: column; line-height: 1; font-family: var(--font-title); font-weight: 700; letter-spacing: .06em; }
.brand-sub { font-size: .58rem; color: var(--muted); letter-spacing: .24em; margin-top: 3px; }

.brand-title {
  margin: auto 0 1rem;
  font-family: var(--font-title); font-weight: 700;
  font-size: clamp(2.5rem, 4vw, 4rem); line-height: .98;
  text-transform: uppercase; letter-spacing: .02em;
}
.brand-lead { max-width: 26rem; color: var(--muted); line-height: 1.6; margin: 0 0 1.75rem; }
.brand-lead strong { color: var(--text); }

.brand-feats { list-style: none; padding: 0; margin: 0; display: grid; gap: .7rem; }
.brand-feats li { display: flex; align-items: center; gap: .6rem; color: var(--muted); font-weight: 500; }
.brand-feats svg { color: var(--accent); flex: none; }

/* ── Colonne formulaire ── */
.auth-main {
  display: grid; place-items: center;
  padding: 1.5rem;
  background:
    radial-gradient(900px 600px at 80% 0%, rgba(var(--accent-rgb), .1), transparent 45%),
    var(--bg);
}
.auth-card {
  position: relative;
  width: min(440px, 96vw);
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--panel);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.auth-card::before {
  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;
  background: linear-gradient(90deg, var(--accent), var(--accent-l, var(--accent)));
}

/* Marque compacte (mobile) */
.auth-mobi-brand { display: flex; align-items: center; gap: .6rem; padding: 1.1rem 1.25rem 0; }
.auth-mobi-brand img { width: 38px; height: 38px; border-radius: 9px; object-fit: cover; flex: none; }
.auth-mobi-brand strong { display: block; font-family: var(--font-title); font-weight: 700; letter-spacing: .06em; line-height: 1; }
.auth-mobi-brand span { font-size: .56rem; color: var(--muted); letter-spacing: .22em; }
.auth-top {
  display: flex; align-items: center; justify-content: space-between;
  padding: 1rem 1.25rem; border-bottom: 1px solid var(--border);
}
.auth-back { display: inline-flex; align-items: center; gap: .35rem; color: var(--muted); text-decoration: none; font-size: .85rem; font-weight: 600; transition: color .15s; }
.auth-back:hover { color: var(--accent-l); }
.icon-btn { border: 1px solid var(--border); background: transparent; color: var(--text); border-radius: 10px; padding: 8px; cursor: pointer; transition: border-color .15s; }
.icon-btn:hover { border-color: color-mix(in srgb, var(--accent) 50%, var(--border)); }

.auth-form { padding: 1.5rem 1.25rem 1rem; }
.auth-h2 { margin: 0; font-family: var(--font-title); font-weight: 700; font-size: 1.6rem; text-transform: uppercase; letter-spacing: .04em; }
.auth-hint { margin: .25rem 0 1.25rem; color: var(--muted); font-size: .9rem; }
.label.mt { margin-top: .9rem; }

.field { position: relative; }
.field .input { padding-right: 44px; }
.field-btn {
  position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
  border: 1px solid var(--border); background: transparent; color: var(--text);
  border-radius: 10px; padding: 6px 8px; cursor: pointer;
}

.msg { min-height: 20px; margin-top: 10px; font-size: .875rem; }
.input-error { border-color: var(--red); box-shadow: 0 0 0 3px color-mix(in srgb, var(--red) 18%, transparent); }
.notice {
  display: flex; align-items: flex-start; gap: .5rem;
  margin: 0 0 1rem; padding: .6rem .75rem; border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  font-size: .875rem; line-height: 1.4;
}
.notice svg { flex: none; margin-top: 1px; color: var(--accent-l, var(--accent)); }
.caps { display: flex; align-items: center; gap: .35rem; margin: .4rem 0 0; font-size: .8rem; font-weight: 600; color: var(--yellow, #eab308); }
.auth-foot { margin: .85rem 0 0; padding-top: .85rem; border-top: 1px solid var(--border); font-size: .78rem; line-height: 1.45; color: var(--muted); }
.error { color: var(--red); }
.muted { color: var(--muted); }

.auth-submit { width: 100%; justify-content: center; margin-top: 1.1rem; padding: .7rem; font-size: 1rem; }

.auth-meta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 12px; margin-top: 1rem; font-size: .85rem; }
.auth-link { color: var(--accent-l); text-decoration: none; font-weight: 600; }
.auth-link:hover { text-decoration: underline; }

@media (min-width: 880px) {
  .auth { grid-template-columns: 1.05fr .95fr; }
  .auth-brand { display: block; }
  .auth-mobi-brand { display: none; }
}
@media (max-width: 520px) {
  .auth-main { padding: 1rem .85rem; }
  .auth-form { padding: 1.25rem 1rem 1rem; }
}
</style>
