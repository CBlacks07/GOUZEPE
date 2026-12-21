<template>
  <AppLayout season-label="Admin Tournois">
    <div class="page-wrap admin-tournois-wrap">
      <PageHeader kicker="eFootball" title="Tournois"
                  sub="Crée un tournoi, inscris les joueurs puis saisis les scores du tableau.">
        <select v-if="tournaments.length" class="input at-pick" :value="selected?.id || ''" :aria-label="'Tournoi'"
                @change="pickTournament($event.target.value)">
          <option value="">Tous les tournois</option>
          <option v-for="t in tournaments" :key="t.id" :value="t.id">{{ t.name }} · {{ statusLabel(t.status) }}</option>
        </select>
        <button type="button" class="btn-primary" :aria-expanded="String(showCreate)" @click="showCreate = !showCreate">
          <XIcon v-if="showCreate" class="w-4 h-4" /><PlusIcon v-else class="w-4 h-4" />
          {{ showCreate ? 'Fermer' : 'Nouveau tournoi' }}
        </button>
      </PageHeader>
      <!-- Création : sur toute la largeur, ouverte depuis l'en-tête -->
      <section v-if="showCreate" class="card at-create reveal">
        <div class="at-create-head">
          <h2>Nouveau tournoi</h2>
          <button type="button" class="btn-ghost" aria-label="Fermer" @click="showCreate = false"><XIcon class="w-4 h-4" /></button>
        </div>
        <div class="at-form">
              <div>
                <label class="label">Nom</label>
                <input v-model="newT.name" type="text" class="input" placeholder="Cup #1" />
              </div>
              <div>
                <label class="label">Format</label>
                <select v-model="newT.format" class="input">
                  <option value="single_elimination">Élimination simple</option>
                  <option value="double_elimination">Double élimination</option>
                  <option value="round_robin">Round Robin</option>
                  <option value="groups_knockout">Groupes + Finales</option>
                </select>
              </div>
              <template v-if="newT.format === 'round_robin'">
                <div>
                  <label class="label">Mode matchs (Round Robin)</label>
                  <select v-model="newT.rrMatchMode" class="input">
                    <option value="single">Match simple</option>
                    <option value="home_away">Aller / Retour</option>
                  </select>
                </div>
                <div>
                  <label class="label">Mode classement (Round Robin)</label>
                  <select v-model="newT.rrStandingsMode" class="input">
                    <option value="goals">Points + buts (BM/BC/DIFF)</option>
                    <option value="wins">Victoires uniquement</option>
                  </select>
                </div>
              </template>
              <div>
                <label class="label">Date & heure</label>
                <input v-model="newT.startsAtInput" type="datetime-local" class="input" />
              </div>
              <div class="space-y-2">
                <label class="inline-flex items-center gap-2 text-sm text-gz-text cursor-pointer">
                  <input v-model="newT.memberTournament" type="checkbox" class="accent-(--green)" />
                  Tournoi membre
                </label>
                <div v-if="newT.memberTournament" class="pl-5 space-y-1.5 border-l-2 border-gz-green/30">
                  <p class="text-xs text-gz-muted font-medium">Comptant pour le titre D1 ?</p>
                  <div class="flex gap-4">
                    <label class="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                      <input v-model="newT.countsForTitle" type="radio" :value="true" class="accent-(--green)" />
                      <span class="text-gz-text">Oui</span>
                    </label>
                    <label class="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                      <input v-model="newT.countsForTitle" type="radio" :value="false" class="accent-(--green)" />
                      <span class="text-gz-text">Non</span>
                    </label>
                  </div>
                  <p class="text-[11px] text-gz-muted leading-snug">
                    <span v-if="newT.countsForTitle">Les résultats compteront dans le classement D1.</span>
                    <span v-else>Tournoi amical — sans impact sur le classement D1.</span>
                  </p>
                </div>
              </div>
              <button @click="createTournament" :disabled="creating" class="btn-primary w-full justify-center at-create-btn" title="Créer un tournoi">
                <Loader2Icon v-if="creating" class="w-3.5 h-3.5 animate-spin" />
                <PlusIcon v-else class="w-3.5 h-3.5" />
                Créer
              </button>
        </div>
      </section>

      <div class="min-w-0 space-y-4">
          <section v-if="!selected" class="gz-panel reveal delay-1">
            <header class="gz-panel-head">
              <h2 class="gz-panel-title">Tournois</h2>
              <span v-if="!loadingList" class="at-count">{{ tournaments.length }}</span>
            </header>
            <div v-if="loadingList" class="at-empty">Chargement…</div>
            <div v-else-if="!tournaments.length" class="at-empty">
              <p>Aucun tournoi pour l'instant.</p>
              <button v-if="!showCreate" type="button" class="btn-primary" @click="showCreate = true"><PlusIcon class="w-4 h-4" /> Nouveau tournoi</button>
            </div>
            <div v-else class="at-list">
              <button v-for="t in tournaments" :key="t.id" type="button" class="gz-row at-row" @click="selectTournament(t)">
                <span class="gz-row-main">
                  <span class="gz-row-title">{{ t.name }}</span>
                  <span class="gz-row-sub">{{ formatLabel(t.format) }}</span>
                </span>
                <BaseBadge :variant="statusVariant(t.status)" class="shrink-0">{{ statusLabel(t.status) }}</BaseBadge>
              </button>
            </div>
          </section>

          <template v-else>
            <section class="card reveal delay-1">
              <div class="flex items-start justify-between flex-wrap gap-3">
                <div>
                  <h1 class="text-xl font-bold text-gz-text">{{ selected.name }}</h1>
                  <div class="flex gap-2 mt-1 flex-wrap">
                    <BaseBadge :variant="statusVariant(selected.status)">{{ statusLabel(selected.status) }}</BaseBadge>
                    <span class="text-sm text-gz-muted">{{ formatLabel(selected.format) }}</span>
                    <span v-if="selected.format === 'round_robin'" class="text-sm text-gz-muted">
                      • {{ rrMatchModeLabel(selected.rr_match_mode) }} • {{ rrStandingsModeLabel(selected.rr_standings_mode) }}
                    </span>
                    <span class="text-sm text-gz-muted">
                      <template v-if="!isMemberTournament">• Tournoi ouvert (noms libres)</template>
                      <template v-else-if="selected.counts_for_title">• Tournoi membre <span class="text-gz-green font-medium">· Compte pour le titre D1</span></template>
                      <template v-else>• Tournoi membre <span class="text-gz-muted">· Amical</span></template>
                    </span>
                    <span v-if="selected.participants?.length" class="text-sm text-gz-muted">• {{ selected.participants.length }} participants</span>
                  </div>
                </div>

                <div class="admin-actions">
                  <button
                    v-if="selected.status === 'draft'"
                    @click="generateBracket"
                    :disabled="generating"
                    class="btn-primary w-full sm:w-auto justify-center"
                    title="Générer le tableau"
                  >
                    <Loader2Icon v-if="generating" class="w-3.5 h-3.5 animate-spin" />
                    Générer le tableau
                  </button>

                  <button
                    v-if="selected.status !== 'live' && selected.status !== 'archived'"
                    @click="changeStatus('live')"
                    class="btn w-full sm:w-auto justify-center"
                    title="Passer en direct"
                  >
                    En direct
                  </button>

                  <button
                    v-if="selected.status === 'live'"
                    @click="changeStatus('completed')"
                    class="btn w-full sm:w-auto justify-center"
                    title="Marquer comme terminé"
                  >
                    Terminer
                  </button>

                  <button
                    v-if="selected.status !== 'cancelled' && selected.status !== 'archived' && selected.status !== 'completed'"
                    @click="changeStatus('cancelled')"
                    class="btn btn-ghost w-full sm:w-auto justify-center text-gz-red"
                    title="Annuler ce tournoi"
                  >
                    Annuler
                  </button>

                  <button
                    v-if="selected.status === 'completed' || selected.status === 'cancelled'"
                    @click="changeStatus('archived')"
                    class="btn w-full sm:w-auto justify-center"
                    title="Archiver ce tournoi"
                  >
                    Archiver
                  </button>

                  <button
                    v-if="selected.status === 'completed' || selected.status === 'archived'"
                    @click="printTournamentResults"
                    :disabled="printing"
                    class="btn w-full sm:w-auto justify-center"
                    title="Télécharger les résultats en PDF"
                  >
                    <Loader2Icon v-if="printing" class="w-3.5 h-3.5 animate-spin" />
                    <DownloadIcon v-else class="w-3.5 h-3.5" />
                    Télécharger les résultats
                  </button>

                  <button @click="deleteTournament" class="btn-danger w-full sm:w-auto justify-center" title="Supprimer ce tournoi">
                    <Trash2Icon class="w-3.5 h-3.5" />
                    Supprimer
                  </button>
                </div>
              </div>
              <div class="mt-3 space-y-2">
                <!-- Date, mode des matchs et classement sur une seule ligne (retour à la ligne sur petit écran) -->
                <div class="flex flex-wrap items-end gap-2">
                  <div class="flex-1 min-w-52">
                    <label class="label">Date & heure du tournoi</label>
                    <input v-model="selectedStartsAtInput" type="datetime-local" class="input" />
                  </div>
                  <template v-if="selected?.format === 'round_robin'">
                    <div class="flex-1 min-w-40">
                      <label class="label">Matchs (Round Robin)</label>
                      <select v-model="selectedRrMatchMode" class="input">
                        <option value="single">Match simple</option>
                        <option value="home_away">Aller / Retour</option>
                      </select>
                    </div>
                  <div class="flex-1 min-w-48">
                    <label class="label">Classement</label>
                    <select v-model="selectedRrStandingsMode" class="input">
                      <option value="goals">Points + buts (BM/BC/DIFF)</option>
                      <option value="wins">Victoires uniquement</option>
                    </select>
                  </div>
                  </template>
                </div>
                <div class="flex items-end gap-2 flex-wrap sm:flex-nowrap">
                  <div class="flex-1 min-w-0 w-full">
                    <label class="label">Commentaire (affiché sur l'accueil à cette date)</label>
                    <textarea
                      v-model="selectedDayComment"
                      rows="2"
                      class="input min-h-13"
                      placeholder="Commentaire de la journée tournoi..."
                    />
                  </div>
                  <button @click="saveTournamentMeta" :disabled="savingMeta" class="btn w-full sm:w-auto justify-center shrink-0" title="Sauvegarder date, heure, modes et commentaire">
                    <Loader2Icon v-if="savingMeta" class="w-3.5 h-3.5 animate-spin" />
                    Enregistrer
                  </button>
                </div>
              </div>
            </section>

            <section v-if="selected.status === 'draft'" class="card reveal delay-2">
              <h3 class="font-semibold text-gz-text mb-3">
                Participants ({{ selected.participants?.length || 0 }})
              </h3>

              <div class="space-y-2 mb-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <label class="inline-flex items-center gap-2 text-sm text-gz-text cursor-pointer">
                    <input
                      :checked="isMemberTournament"
                      @change="setTournamentMemberMode($event.target.checked)"
                      type="checkbox"
                      class="accent-(--green)"
                    />
                    Tournoi membre
                  </label>
                  <span class="text-xs text-gz-muted">
                    {{ isMemberTournament ? 'Sélection depuis la base joueurs' : 'Saisie libre des noms participants' }}
                  </span>
                </div>
                <!-- Comptant pour le titre — visible uniquement si tournoi membre -->
                <div v-if="isMemberTournament" class="pl-3 border-l-2 border-gz-green/30 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p class="text-xs text-gz-muted font-medium">Comptant pour le titre D1 ?</p>
                  <div class="flex gap-4">
                    <label class="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                      <input
                        :checked="selected.counts_for_title === true"
                        @change="setCountsForTitle(true)"
                        type="radio"
                        name="counts_for_title"
                        class="accent-(--green)"
                      />
                      <span class="text-gz-text">Oui</span>
                    </label>
                    <label class="inline-flex items-center gap-1.5 text-sm cursor-pointer">
                      <input
                        :checked="selected.counts_for_title !== true"
                        @change="setCountsForTitle(false)"
                        type="radio"
                        name="counts_for_title"
                        class="accent-(--green)"
                      />
                      <span class="text-gz-text">Non <span class="text-[11px] text-gz-muted">(amical)</span></span>
                    </label>
                  </div>
                </div>
              </div>

              <div v-if="isMemberTournament" class="space-y-2 mb-3">
                <input
                  v-model="memberSelectionSearch"
                  type="text"
                  class="input"
                  placeholder="Rechercher un joueur..."
                />
                <div class="member-picker">
                  <label
                    v-for="p in filteredMemberPlayers"
                    :key="p.player_id"
                    class="member-picker-item"
                  >
                    <input
                      v-model="memberSelection"
                      type="checkbox"
                      :value="p.player_id"
                      class="accent-(--green)"
                    />
                    <span class="truncate">{{ p.name || p.player_id }}</span>
                    <span class="text-gz-muted text-xs">({{ p.player_id }})</span>
                  </label>
                </div>
                <div class="flex gap-2 flex-col sm:flex-row sm:items-center">
                  <button
                    @click="applyMemberSelection"
                    :disabled="memberSelection.length < 2"
                    class="btn w-full sm:w-auto justify-center"
                    title="Valider les joueurs cochés"
                  >
                    Valider la sélection
                  </button>
                  <button
                    @click="memberSelection = []"
                    class="btn w-full sm:w-auto justify-center"
                    title="Tout décocher"
                  >
                    Tout décocher
                  </button>
                  <span class="text-xs text-gz-muted">{{ memberSelection.length }} sélectionné(s)</span>
                </div>
              </div>

              <div v-else class="space-y-2 mb-3">
                <textarea
                  v-model="manualNamesText"
                  class="input min-h-[110px]"
                  placeholder="Un nom par ligne, ou séparés par des virgules"
                />
                <div class="flex gap-2 flex-col sm:flex-row">
                  <button @click="applyManualParticipants" class="btn w-full sm:w-auto justify-center" title="Appliquer la liste des participants">
                    Appliquer la liste
                  </button>
                  <button @click="manualNamesText=''" class="btn w-full sm:w-auto justify-center" title="Vider la saisie">
                    Vider
                  </button>
                </div>
                <p class="text-xs text-gz-muted">Minimum 2 noms, sans doublons.</p>
              </div>

              <div class="flex flex-wrap gap-2">
                <div
                  v-for="pid in selected.participants || []"
                  :key="pid"
                  class="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gz-panel border border-gz-border text-sm"
                >
                  {{ playerName(pid) }}
                  <button @click="removeParticipant(pid)" class="text-gz-muted hover:text-gz-red transition-colors" title="Retirer ce participant">
                    <XIcon class="w-3 h-3" />
                  </button>
                </div>
              </div>
            </section>

            <!-- Participants d'un tournoi en cours : on ajuste la liste sans perdre les scores déjà saisis. -->
            <section v-if="canEditLiveParticipants" class="card reveal delay-2">
              <details @toggle="onLiveParticipantsToggle">
                <summary class="cursor-pointer font-semibold text-gz-text select-none">
                  Modifier les participants ({{ selected.participants?.length || 0 }})
                </summary>
                <p class="text-xs text-gz-muted mt-2 mb-3">
                  Les scores déjà saisis sont conservés. Un joueur ajouté reçoit ses matchs contre tous les autres ;
                  un joueur retiré perd ses matchs et ses résultats.
                </p>

                <div v-if="isMemberTournament" class="space-y-2">
                  <input v-model="memberSelectionSearch" type="text" class="input" placeholder="Rechercher un joueur..." />
                  <div class="member-picker">
                    <label v-for="p in filteredMemberPlayers" :key="p.player_id" class="member-picker-item">
                      <input v-model="memberSelection" type="checkbox" :value="p.player_id" class="accent-(--green)" />
                      <span class="truncate">{{ p.name || p.player_id }}</span>
                      <span class="text-gz-muted text-xs">({{ p.player_id }})</span>
                    </label>
                  </div>
                </div>
                <div v-else class="space-y-2">
                  <textarea v-model="manualNamesText" class="input min-h-[110px]" placeholder="Un nom par ligne, ou séparés par virgules" />
                </div>

                <div class="flex gap-2 flex-col sm:flex-row sm:items-center mt-3">
                  <button @click="applyLiveParticipants" :disabled="savingLiveParticipants" class="btn-primary w-full sm:w-auto justify-center">
                    <Loader2Icon v-if="savingLiveParticipants" class="w-3.5 h-3.5 animate-spin" />
                    Appliquer les changements
                  </button>
                  <span v-if="isMemberTournament" class="text-xs text-gz-muted">{{ memberSelection.length }} sélectionné(s)</span>
                </div>
              </details>
            </section>

            <section v-else-if="liveParticipantsLocked" class="card reveal delay-2">
              <p class="text-sm text-gz-muted">
                Participants figés : le tableau de ce format dépend de la liste des joueurs. En cours de tournoi,
                seul le format « Toutes rondes » permet d'ajouter ou de retirer un joueur.
              </p>
            </section>

            <section v-if="selected.status !== 'draft'" class="card bracket-shell reveal delay-2">
              <div v-if="loadingBracket" class="text-gz-muted text-sm py-8 text-center">Chargement...</div>
              <template v-else>
                <BracketSE
                  v-if="selected.format === 'single_elimination'"
                  :matches="matches"
                  :admin-mode="true"
                  :persist-key="`tournois-admin-${selected?.id || 'none'}-se`"
                  @score-saved="onScoreSaved"
                />
                <BracketDE
                  v-else-if="selected.format === 'double_elimination'"
                  :matches="matches"
                  :admin-mode="true"
                  :persist-key="`tournois-admin-${selected?.id || 'none'}-de`"
                  @score-saved="onScoreSaved"
                />
                <template v-else-if="selected.format === 'round_robin'">
                  <BracketRR
                    :matches="matches"
                    :standings="rrStandings"
                    :standings-mode="selected.rr_standings_mode || 'goals'"
                    :admin-mode="true"
                    @score-saved="onScoreSaved"
                    @show-saisie-rapide="showSaisieRapide = true"
                  />
                  <ScoreSaisieRapide
                    v-if="showSaisieRapide"
                    :pair-rows="rrPairRows"
                    :has-retour="selected.rr_match_mode === 'home_away'"
                    :cache-key="`t-${selected.id}`"
                    @close="showSaisieRapide = false"
                    @batch-save="onBatchScoresSaved"
                  />
                </template>
                <div
                  v-else-if="selected.format === 'groups_knockout'"
                  class="space-y-4"
                >
                  <section class="rounded-xl border border-gz-border/45 p-3 bg-gz-panel/40">
                    <div class="flex items-center justify-between mb-3 gap-2 flex-wrap">
                      <h3 class="text-xs font-semibold uppercase tracking-wide text-gz-muted">Phase de groupes</h3>
                      <span class="text-xs text-gz-muted">{{ groupMatches.length }} match(s)</span>
                    </div>
                    <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
                      <div
                        v-for="grp in groupMatchBuckets"
                        :key="`gm-${grp.group_no}`"
                        class="rounded-lg border border-gz-border/40 p-2 bg-gz-panel/30"
                      >
                        <div class="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-gz-muted">
                          Groupe {{ groupLabel(grp.group_no) }}
                        </div>
                        <BracketRR
                          :matches="grp.matches"
                          :standings="[]"
                          :admin-mode="true"
                          @score-saved="onScoreSaved"
                        />
                      </div>
                    </div>
                  </section>

                  <section v-if="groupStandings.length" class="rounded-xl border border-gz-border/45 p-3 bg-gz-panel/40">
                    <h3 class="text-xs font-semibold uppercase tracking-wide text-gz-muted mb-3">
                      Classements des groupes
                    </h3>
                    <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
                      <div
                        v-for="grp in groupStandings"
                        :key="`grp-${grp.group_no}`"
                        class="rounded-lg border border-gz-border/40 overflow-hidden"
                      >
                        <div class="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gz-muted border-b border-gz-border/35">
                          Groupe {{ groupLabel(grp.group_no) }}
                        </div>
                        <div class="group-table-scroll">
                          <table class="data-table text-xs">
                            <thead>
                              <tr>
                                <th class="w-8">#</th>
                                <th>Joueur</th>
                                <th class="text-center">J</th>
                                <th class="text-center">V</th>
                                <th class="text-center">N</th>
                                <th class="text-center">D</th>
                                <th class="text-center">BM</th>
                                <th class="text-center">BC</th>
                                <th class="text-center">Diff</th>
                                <th class="text-center">Pts</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr v-for="(s, idx) in grp.standings || []" :key="s.participant_id || `${grp.group_no}-${idx}`">
                                <td class="text-center text-gz-muted">{{ idx + 1 }}</td>
                                <td class="font-medium truncate">{{ s.name }}</td>
                                <td class="text-center text-gz-muted">{{ playedOf(s) }}</td>
                                <td class="text-center text-gz-green">{{ winOf(s) }}</td>
                                <td class="text-center text-gz-muted">{{ drawOf(s) }}</td>
                                <td class="text-center text-gz-red">{{ lossOf(s) }}</td>
                                <td class="text-center">{{ bfOf(s) }}</td>
                                <td class="text-center">{{ bcOf(s) }}</td>
                                <td class="text-center" :class="diffOf(s) > 0 ? 'text-gz-green' : diffOf(s) < 0 ? 'text-gz-red' : 'text-gz-muted'">
                                  {{ diffOf(s) > 0 ? '+' : '' }}{{ diffOf(s) }}
                                </td>
                                <td class="text-center font-semibold">{{ ptsOf(s) }}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section class="rounded-xl border border-gz-border/45 p-3 bg-gz-panel/40">
                    <div class="flex items-center justify-between mb-3 gap-2 flex-wrap">
                      <h3 class="text-xs font-semibold uppercase tracking-wide text-gz-muted">Tableau final</h3>
                      <span class="text-xs text-gz-muted">{{ knockoutMatches.length }} match(s)</span>
                    </div>
                    <BracketSE
                      v-if="knockoutMatches.length"
                      :matches="knockoutMatches"
                      :admin-mode="true"
                      :persist-key="`tournois-admin-${selected?.id || 'none'}-gk-ko`"
                      @score-saved="onScoreSaved"
                    />
                    <div v-else class="py-4 space-y-3">
                      <div class="text-sm text-gz-muted">Tableau final non genere pour ce tournoi.</div>
                      <button
                        v-if="shouldShowKnockoutGenerate"
                        @click="generateKnockoutFromGroups()"
                        :disabled="generatingKnockout"
                        class="btn-primary w-full sm:w-auto justify-center"
                        title="Générer le tableau final depuis les groupes"
                      >
                        <Loader2Icon v-if="generatingKnockout" class="w-3.5 h-3.5 animate-spin" />
                        Générer le tableau final
                      </button>
                    </div>
                  </section>
                </div>
              </template>
            </section>
          </template>
      </div>
    </div>
  </AppLayout>
</template>

<script setup>
import PageHeader from '@/components/ui/PageHeader.vue'
import { askConfirm } from '@/composables/useConfirm'
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BracketSE from '@/components/tournament/BracketSE.vue'
import BracketDE from '@/components/tournament/BracketDE.vue'
import BracketRR from '@/components/tournament/BracketRR.vue'
import ScoreSaisieRapide from '@/components/tournament/ScoreSaisieRapide.vue'
import { useAPI, mediaUrl } from '@/composables/useAPI'
import { useToast } from '@/composables/useToast'
import { createSaveGuard, createCoalescedRefresh } from '@/composables/useRealtimeGuard'
import { useSessionState } from '@/composables/useSessionState'
import { useSiteSettings } from '@/stores/siteSettings'
import { onRealtimeEvent, joinRealtimeRoom, leaveRealtimeRoom } from '@/composables/useRealtimeSocket'
import { applyIdStandings } from '@/utils/tournamentLabels'
import { openTournamentSheet } from '@/utils/tournamentSheet'
import { PlusIcon, Trash2Icon, XIcon, Loader2Icon, ZapIcon, ArrowLeftIcon, DownloadIcon } from 'lucide-vue-next'

const api = useAPI()
const { success, error: toastError } = useToast()
const site = useSiteSettings()
const printing = ref(false)

// Écho temps réel de nos propres sauvegardes : le serveur rediffuse "tournament:changed" a tout le
// monde dans le salon, nous y compris. Sans ce garde-fou, chaque score enregistre (surtout en rafale
// via la saisie rapide) declenchait un re-fetch complet + saut de scroll en plus de la mise a jour deja
// faite localement par onScoreSaved/onBatchScoresSaved -- d'ou le rafraichissement visible "en boucle".
const saveGuard = createSaveGuard()

const tournaments = ref([])
const selected = ref(null)
const showCreate = ref(false)
// Liste déroulante de l'en-tête : un id ouvre le tournoi, vide revient à la liste
function pickTournament(id) {
  const t = tournaments.value.find((x) => String(x.id) === String(id))
  if (t) selectTournament(t)
  else { selected.value = null; selectedTournamentId.value = null }
}
const matches = ref([])
const rrStandings = ref([])
const groupStandings = ref([])
const allPlayers = ref([])
const loadingList = ref(false)
const loadingBracket = ref(false)
const creating = ref(false)
const showSaisieRapide = ref(false)
const generating = ref(false)
const generatingKnockout = ref(false)
const savingMeta = ref(false)
const memberSelection = ref([])
const memberSelectionSearch = ref('')
const manualNamesText = ref('')
const selectedStartsAtInput = ref('')
const selectedDayComment = ref('')
const selectedRrMatchMode = ref('single')
const selectedRrStandingsMode = ref('goals')
const newT = ref({
  name: '',
  format: 'single_elimination',
  startsAtInput: '',
  memberTournament: false,
  countsForTitle: false,
  rrMatchMode: 'single',
  rrStandingsMode: 'goals',
})
const selectedTournamentId = ref(null)
let realtimeOffTournamentChanged = null
let joinedTournamentRoom = ''

useSessionState('efoot.ui.admin.tournois.v1', {
  selectedTournamentId,
  selectedStartsAtInput,
  selectedDayComment,
  selectedRrMatchMode,
  selectedRrStandingsMode,
})

const groupMatches = computed(() =>
  matches.value.filter((m) => m.bracket_side === 'G' || (m.group_no !== null && m.group_no !== undefined))
)

const knockoutMatches = computed(() =>
  matches.value.filter((m) => !(m.bracket_side === 'G' || (m.group_no !== null && m.group_no !== undefined)))
)

const groupMatchBuckets = computed(() => {
  const map = new Map()
  for (const m of groupMatches.value) {
    const key = Number.isFinite(Number(m.group_no)) ? Number(m.group_no) : 0
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(m)
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([group_no, list]) => ({ group_no, matches: list }))
})

const allGroupMatchesCompleted = computed(() => {
  if (!groupMatches.value.length) return false
  return groupMatches.value.every(isMatchCompleted)
})

const shouldShowKnockoutGenerate = computed(() => (
  selected.value?.format === 'groups_knockout'
  && allGroupMatchesCompleted.value
  && knockoutMatches.value.length === 0
))

const filteredMemberPlayers = computed(() => {
  const q = String(memberSelectionSearch.value || '').trim().toLowerCase()
  return allPlayers.value.filter((p) => {
    if (!q) return true
    const name = String(p?.name || '').toLowerCase()
    const pid = String(p?.player_id || '').toLowerCase()
    return name.includes(q) || pid.includes(q)
  })
})
const isMemberTournament = computed(() => selected.value?.member_tournament !== false)

function playerName(pid) {
  return String(pid || '')
}

function playerDisplay(player) {
  return String(player?.name || player?.player_id || '').trim()
}

function mapParticipantsToMemberIds(participants) {
  const tokens = (participants || []).map((x) => String(x || '').trim()).filter(Boolean)
  const byId = new Map(allPlayers.value.map((p) => [String(p.player_id).toLowerCase(), p.player_id]))
  const byName = new Map()
  for (const p of allPlayers.value) {
    const key = String(p?.name || '').trim().toLowerCase()
    if (!key) continue
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(String(p.player_id))
  }

  const out = []
  const seen = new Set()
  for (const token of tokens) {
    const key = token.toLowerCase()
    let pid = byId.get(key) || null
    if (!pid) {
      const candidates = byName.get(key) || []
      if (candidates.length === 1) pid = candidates[0]
    }
    if (pid && !seen.has(pid)) {
      seen.add(pid)
      out.push(pid)
    }
  }
  return out
}

function syncMemberSelectionFromParticipants() {
  memberSelection.value = mapParticipantsToMemberIds(selected.value?.participants || [])
}

function capturePageScroll() {
  const root = document.scrollingElement || document.documentElement
  return {
    x: window.scrollX || window.pageXOffset || root?.scrollLeft || 0,
    y: window.scrollY || window.pageYOffset || root?.scrollTop || 0,
  }
}

function restorePageScroll(pos, frames = 8) {
  if (!pos) return
  const x = Math.max(0, Number(pos.x) || 0)
  const y = Math.max(0, Number(pos.y) || 0)
  const apply = () => window.scrollTo(x, y)
  apply()
  let n = 0
  const tick = () => {
    n += 1
    apply()
    if (n < frames) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  setTimeout(apply, 30)
  setTimeout(apply, 120)
}

async function syncTournamentRoom(tournamentId) {
  const room = Number.isInteger(Number(tournamentId)) && Number(tournamentId) > 0
    ? `tournament:${Number(tournamentId)}`
    : ''
  if (joinedTournamentRoom && joinedTournamentRoom !== room) {
    await leaveRealtimeRoom(joinedTournamentRoom)
    joinedTournamentRoom = ''
  }
  if (room && joinedTournamentRoom !== room) {
    await joinRealtimeRoom(room)
    joinedTournamentRoom = room
  }
}

// Événements reçus depuis le dernier rechargement : traités en un seul passage.
const realtimeIds = new Set()
const refreshFromRealtime = createCoalescedRefresh(async () => {
  const ids = new Set(realtimeIds)
  realtimeIds.clear()
  try {
    const { data } = await api.get('/tournaments')
    tournaments.value = data.tournaments || []
    if (selected.value && ids.has(Number(selected.value.id))) {
      const tournamentId = Number(selected.value.id)
      const scrollPos = capturePageScroll()
      const fresh = tournaments.value.find((t) => Number(t.id) === tournamentId)
      if (fresh) {
        await selectTournament(fresh, { quiet: true })
        await nextTick()
        restorePageScroll(scrollPos)
      } else {
        await syncTournamentRoom(null)
        selectedTournamentId.value = null
        selected.value = null
        matches.value = []
        rrStandings.value = []
        groupStandings.value = []
      }
    }
  } catch (_) {}
})

function bindRealtimeListeners() {
  if (realtimeOffTournamentChanged) return
  realtimeOffTournamentChanged = onRealtimeEvent('tournament:changed', (event = {}) => {
    const tournamentId = Number(event.tournamentId || 0)
    if (!Number.isInteger(tournamentId) || tournamentId <= 0) return
    // Écho de notre propre enregistrement : la page est déjà à jour.
    if (saveGuard.isEcho()) return
    realtimeIds.add(tournamentId)
    refreshFromRealtime.trigger()
  })
}

function unbindRealtimeListeners() {
  refreshFromRealtime.cancel()
  if (realtimeOffTournamentChanged) realtimeOffTournamentChanged()
  realtimeOffTournamentChanged = null
}

onMounted(async () => {
  bindRealtimeListeners()
  loadingList.value = true
  try {
    const [tRes, pRes] = await Promise.all([api.get('/tournaments'), api.get('/players')])
    tournaments.value = tRes.data.tournaments || []
    allPlayers.value = (pRes.data.players || []).sort((a, b) =>
      (a.name || a.player_id).localeCompare(b.name || b.player_id, 'fr')
    )
    const wantedId = Number(selectedTournamentId.value || 0)
    if (wantedId > 0) {
      const found = tournaments.value.find((t) => Number(t.id) === wantedId)
      if (found) await selectTournament(found)
    }
  } catch (_) {}
  loadingList.value = false
})

onUnmounted(() => {
  if (joinedTournamentRoom) void leaveRealtimeRoom(joinedTournamentRoom).catch(() => {})
  joinedTournamentRoom = ''
  unbindRealtimeListeners()
})

async function createTournament() {
  if (!newT.value.name.trim()) return
  creating.value = true
  try {
    const startsAt = String(newT.value.startsAtInput || '').trim()
    const { data } = await api.post('/admin/tournaments', {
      name: newT.value.name,
      format: newT.value.format,
      starts_at: startsAt || null,
      member_tournament: !!newT.value.memberTournament,
      counts_for_title: !!newT.value.memberTournament && !!newT.value.countsForTitle,
      rr_match_mode: newT.value.format === 'round_robin' ? newT.value.rrMatchMode : 'single',
      rr_standings_mode: newT.value.format === 'round_robin' ? newT.value.rrStandingsMode : 'goals',
    })
    const t = data.tournament || data
    tournaments.value.unshift(t)
    newT.value = {
      name: '',
      format: 'single_elimination',
      startsAtInput: '',
      memberTournament: false,
      countsForTitle: false,
      rrMatchMode: 'single',
      rrStandingsMode: 'goals',
    }
    showCreate.value = false
    selectTournament(t)
    success('Tournoi créé')
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
  creating.value = false
}

// quiet : rechargement en arrière-plan (temps réel) — on garde le tableau affiché au lieu de le vider.
async function selectTournament(t, { quiet = false } = {}) {
  selectedTournamentId.value = Number(t?.id || 0) || null
  if (!quiet) {
  matches.value = []
  rrStandings.value = []
  groupStandings.value = []
  loadingBracket.value = true
  }
  try {
    const { data } = await api.get(`/tournaments/${t.id}`)
    const tournament = data.tournament || t
    const participants = Array.isArray(data.participants) ? data.participants : []

    const participantNames = participants
      .map((p) => String(p.player_id || p.display_name || p.name || '').trim())
      .filter(Boolean)

    selected.value = {
      ...tournament,
      member_tournament: tournament.member_tournament !== false,
      participants: participantNames,
      participants_count: tournament.participants_count ?? participantNames.length,
    }
    await syncTournamentRoom(selected.value.id)
    syncMemberSelectionFromParticipants()
    selectedStartsAtInput.value = toDatetimeLocalValue(tournament.starts_at)
    selectedDayComment.value = String(tournament.day_comment || '')
    selectedRrMatchMode.value = String(tournament.rr_match_mode || 'single')
    selectedRrStandingsMode.value = String(tournament.rr_standings_mode || 'goals')
    matches.value = normalizeMatches(data.matches || [], tournament.format)

    if (tournament.format === 'round_robin' || tournament.format === 'groups_knockout') {
      const { data: s } = await api.get(`/tournaments/${t.id}/standings`)
      if (tournament.format === 'round_robin') {
        rrStandings.value = applyIdStandings(s.standings || [], true)
        groupStandings.value = []
      } else {
        rrStandings.value = []
        groupStandings.value = (s.groups || []).map((g) => ({ ...g, standings: applyIdStandings(g.standings || [], true) }))
      }
    }
  } catch (_) {}
  loadingBracket.value = false
}


// ===== Participants d'un tournoi en cours (format « Toutes rondes » uniquement) =====
const canEditLiveParticipants = computed(() => selected.value?.status === 'live' && selected.value?.format === 'round_robin')
const liveParticipantsLocked = computed(() => selected.value?.status === 'live' && selected.value?.format !== 'round_robin')
const savingLiveParticipants = ref(false)

// Champ « noms libres » : on y recopie la liste actuelle à l'ouverture du panneau.
function onLiveParticipantsToggle(e) {
  if (e.target?.open && !isMemberTournament.value) manualNamesText.value = (selected.value?.participants || []).join('\n')
}

async function applyLiveParticipants() {
  if (!selected.value || savingLiveParticipants.value) return
  const names = isMemberTournament.value
    ? [...new Set((memberSelection.value || []).map((x) => String(x || '').trim()).filter(Boolean))]
    : parseManualNames(manualNamesText.value)
  if (names.length < 2) { toastError('Il faut au moins 2 participants'); return }

  const lower = (v) => String(v || '').toLowerCase()
  const current = selected.value.participants || []
  const keep = new Set(names.map(lower))
  const removed = current.filter((t) => !keep.has(lower(t)))
  const added = names.filter((n) => !current.some((c) => lower(c) === lower(n)))
  if (!removed.length && !added.length) { toastError('Aucun changement dans la liste'); return }

  // Un joueur retiré qui a déjà des résultats : on prévient avant d'effacer.
  const played = removed.filter((token) => matches.value.some((m) =>
    isMatchCompleted(m) && [m.p1_player_id || m.p1_name, m.p2_player_id || m.p2_name].some((x) => lower(x) === lower(token))))
  if (played.length && !(await askConfirm({
    title: 'Retirer des joueurs avec résultats',
    message: `${played.join(', ')} ${played.length > 1 ? 'ont' : 'a'} déjà des résultats : ils seront supprimés avec le joueur et le classement sera recalculé.\n\nContinuer ?`,
    confirmLabel: 'Retirer et recalculer', danger: true }))) return

  savingLiveParticipants.value = true
  saveGuard.begin()
  try {
    await api.put(`/admin/tournaments/${selected.value.id}/participants/live`, { names })
    await selectTournament(selected.value, { quiet: true })
    success(`Participants mis à jour (${added.length} ajouté(s), ${removed.length} retiré(s))`)
  } catch (e) {
    toastError(e.response?.data?.error || 'Modification impossible')
  } finally {
    saveGuard.end()
    savingLiveParticipants.value = false
  }
}

async function removeParticipant(pid) {
  const names = (selected.value.participants || []).filter((p) => p !== pid)
  if (names.length < 2) {
    toastError('Il faut au moins 2 participants')
    return
  }
  await updateParticipants(names)
}

async function applyManualParticipants() {
  const names = parseManualNames(manualNamesText.value)
  if (names.length < 2) {
    toastError('Il faut au moins 2 participants')
    return
  }
  await updateParticipants(names)
}

async function applyMemberSelection() {
  if (!selected.value) return
  const ids = [...new Set((memberSelection.value || []).map((x) => String(x || '').trim()).filter(Boolean))]
  if (ids.length < 2) {
    toastError('Il faut au moins 2 participants')
    return
  }
  await updateParticipants(ids)
}

async function setTournamentMemberMode(enabled) {
  if (!selected.value) return
  try {
    const { data } = await api.patch(`/admin/tournaments/${selected.value.id}`, {
      member_tournament: !!enabled,
      ...(!enabled ? { counts_for_title: false } : {}),
    })
    const tournament = data.tournament || selected.value
    selected.value = {
      ...selected.value,
      ...tournament,
      member_tournament: tournament.member_tournament !== false,
      counts_for_title: enabled ? (tournament.counts_for_title ?? false) : false,
    }
    const idx = tournaments.value.findIndex((t) => t.id === selected.value.id)
    if (idx !== -1) {
      tournaments.value[idx] = {
        ...tournaments.value[idx],
        member_tournament: selected.value.member_tournament,
      }
    }
    if (enabled) {
      manualNamesText.value = ''
      syncMemberSelectionFromParticipants()
    } else {
      memberSelection.value = []
      manualNamesText.value = (selected.value.participants || []).join('\n')
    }
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
}

async function setCountsForTitle(value) {
  if (!selected.value) return
  try {
    const { data } = await api.patch(`/admin/tournaments/${selected.value.id}`, { counts_for_title: !!value })
    const tournament = data.tournament || selected.value
    selected.value = { ...selected.value, ...tournament, counts_for_title: !!value }
    const idx = tournaments.value.findIndex((t) => t.id === selected.value.id)
    if (idx !== -1) tournaments.value[idx] = { ...tournaments.value[idx], counts_for_title: !!value }
    success(value ? 'Tournoi comptant pour le titre D1' : 'Tournoi amical (ne compte pas pour D1)')
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
}

async function updateParticipants(namesRaw) {
  const names = parseManualNames(Array.isArray(namesRaw) ? namesRaw.join('\n') : String(namesRaw || ''))
  try {
    const { data } = await api.put(`/admin/tournaments/${selected.value.id}/participants`, { names })
    const participantNames = (data.participants || [])
      .map((p) => String(p.player_id || p.display_name || p.name || '').trim())
      .filter(Boolean)
    const tournament = data.tournament || selected.value
    selected.value = {
      ...selected.value,
      ...tournament,
      member_tournament: tournament.member_tournament !== false,
      participants: participantNames,
      participants_count: participantNames.length,
    }
    if (selected.value.member_tournament !== false) {
      syncMemberSelectionFromParticipants()
    }
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
}

function parseManualNames(input) {
  const tokens = String(input || '')
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 256)

  const out = []
  const seen = new Set()
  for (const n of tokens) {
    const key = n.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      out.push(n)
    }
  }
  return out
}

async function generateBracket() {
  generating.value = true
  try {
    await api.post(`/admin/tournaments/${selected.value.id}/generate`)
    const { data } = await api.get('/tournaments')
    tournaments.value = data.tournaments || []
    const fresh = tournaments.value.find((t) => t.id === selected.value.id)
    if (fresh) await selectTournament(fresh)
    success('Bracket genere')
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
  generating.value = false
}

async function changeStatus(status) {
  try {
    await api.put(`/admin/tournaments/${selected.value.id}`, { status })
    selected.value = { ...selected.value, status }
    const idx = tournaments.value.findIndex((t) => t.id === selected.value.id)
    if (idx !== -1) tournaments.value[idx] = { ...tournaments.value[idx], status }
    success('Statut mis a jour')
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
}

async function deleteTournament() {
  if (!selected.value) return
  const isMember = selected.value.member_tournament !== false
  const firstMessage = isMember
    ? `Supprimer le tournoi membre "${selected.value.name}" ?\n\nAttention: cette suppression retirera aussi ses points du classement général.`
    : `Supprimer le tournoi "${selected.value.name}" ?`
  if (!(await askConfirm({ title: 'Supprimer le tournoi', message: firstMessage, confirmLabel: 'Supprimer', danger: true }))) return

  let payload = undefined
  if (isMember) {
    const second = await askConfirm({ title: 'Confirmation finale', message: 'Supprimer ce tournoi membre et recalculer le classement sans ses points ?', confirmLabel: 'Oui, supprimer', danger: true })
    if (!second) return
    payload = { confirm_member_delete: true, confirm_points_reset: true }
  }
  try {
    await api.delete(`/admin/tournaments/${selected.value.id}`, payload ? { data: payload } : undefined)
    tournaments.value = tournaments.value.filter((t) => t.id !== selected.value.id)
    await syncTournamentRoom(null)
    selectedTournamentId.value = null
    selected.value = null
    success('Tournoi supprime')
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
}

async function onScoreSaved({ matchId, score1, score2, done, fail }) {
  saveGuard.begin()
  const scrollPos = capturePageScroll()
  try {
    await api.post(`/admin/tournaments/${selected.value.id}/matches/${matchId}/result`, {
      score_p1: score1,
      score_p2: score2,
    })
    const { data } = await api.get(`/tournaments/${selected.value.id}`)
    if (data.tournament) {
      selected.value = { ...selected.value, ...data.tournament }
      const idx = tournaments.value.findIndex((x) => x.id === selected.value.id)
      if (idx !== -1) tournaments.value[idx] = { ...tournaments.value[idx], ...data.tournament }
    }
    matches.value = normalizeMatches(data.matches || [], selected.value.format)
    if (selected.value.format === 'round_robin' || selected.value.format === 'groups_knockout') {
      const { data: s } = await api.get(`/tournaments/${selected.value.id}/standings`)
      if (selected.value.format === 'round_robin') {
        rrStandings.value = applyIdStandings(s.standings || [], true)
        groupStandings.value = []
      } else {
        rrStandings.value = []
        groupStandings.value = (s.groups || []).map((g) => ({ ...g, standings: applyIdStandings(g.standings || [], true) }))
      }
    }
    const shouldAutoGenerate = shouldShowKnockoutGenerate.value
    done()
    success('Score enregistre')
    if (shouldAutoGenerate) {
      await generateKnockoutFromGroups({ automatic: true })
    }
    await nextTick()
    restorePageScroll(scrollPos, 14)
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
    fail()
  } finally {
    saveGuard.end()
  }

}

// Sauvegarde en rafale (saisie rapide) : un seul appel vers l'endpoint de lot, qui traite tous
// les scores dans UNE transaction cote serveur. Envoyer N requetes (meme en parallele) se heurtait
// toutes au meme verrou de ligne sur le tournoi cote base -- avec un gros lot (40+ scores), ca
// epuisait le pool de connexions et la saisie semblait bloquee indefiniment.
async function onBatchScoresSaved({ edits, done, fail }) {
  saveGuard.begin()
  const scrollPos = capturePageScroll()
  try {
    await api.post(`/admin/tournaments/${selected.value.id}/matches/batch-result`, {
      results: edits.map((edit) => ({ matchId: edit.matchId, score_p1: edit.score1, score_p2: edit.score2 })),
    })

    // Load data once after all saves
    const { data } = await api.get(`/tournaments/${selected.value.id}`)
    if (data.tournament) {
      selected.value = { ...selected.value, ...data.tournament }
      const idx = tournaments.value.findIndex((x) => x.id === selected.value.id)
      if (idx !== -1) tournaments.value[idx] = { ...tournaments.value[idx], ...data.tournament }
    }
    matches.value = normalizeMatches(data.matches || [], selected.value.format)

    if (selected.value.format === 'round_robin' || selected.value.format === 'groups_knockout') {
      const { data: s } = await api.get(`/tournaments/${selected.value.id}/standings`)
      if (selected.value.format === 'round_robin') {
        rrStandings.value = applyIdStandings(s.standings || [], true)
        groupStandings.value = []
      } else {
        rrStandings.value = []
        groupStandings.value = (s.groups || []).map((g) => ({ ...g, standings: applyIdStandings(g.standings || [], true) }))
      }
    }
    
    done()
    showSaisieRapide.value = false
    success(`${edits.length} score(s) enregistrés`)
    await nextTick()
    restorePageScroll(scrollPos, 14)
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
    fail()
  } finally {
    saveGuard.end()
  }

}

async function generateKnockoutFromGroups({ automatic = false } = {}) {
  if (!selected.value || selected.value.format !== 'groups_knockout') return false
  if (!allGroupMatchesCompleted.value) return false
  if (generatingKnockout.value) return false

  generatingKnockout.value = true
  try {
    const { data } = await api.post(`/admin/tournaments/${selected.value.id}/generate-knockout`)
    matches.value = normalizeMatches(data.matches || [], selected.value.format)

    const tournament = data.tournament || null
    if (tournament) {
      selected.value = { ...selected.value, ...tournament }
      const idx = tournaments.value.findIndex((t) => t.id === selected.value.id)
      if (idx !== -1) tournaments.value[idx] = { ...tournaments.value[idx], ...tournament }
    }

    const { data: s } = await api.get(`/tournaments/${selected.value.id}/standings`)
    rrStandings.value = []
    groupStandings.value = (s.groups || []).map((g) => ({ ...g, standings: applyIdStandings(g.standings || [], true) }))
    success(automatic ? 'Tableau final genere automatiquement' : 'Tableau final genere')
    return true
  } catch (e) {
    const message = String(e.response?.data?.error || '')
    const isPendingGroups = Number(e.response?.status || 0) === 400
      && /phase de groupes|pas encore termin/i.test(message)
    if (!(automatic && isPendingGroups)) {
      toastError(message || 'Generation du tableau final impossible')
    }
    return false
  } finally {
    generatingKnockout.value = false
  }
}

function toDatetimeLocalValue(input) {
  if (!input) return ''
  const d = new Date(input)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (v) => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromDatetimeLocalValue(input) {
  const raw = String(input || '').trim()
  if (!raw) return null
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}

async function saveTournamentMeta() {
  if (!selected.value) return
  savingMeta.value = true
  try {
    const payload = {
      starts_at: fromDatetimeLocalValue(selectedStartsAtInput.value),
      day_comment: String(selectedDayComment.value || '').trim() || null,
      ...(selected.value?.format === 'round_robin'
        ? {
          rr_match_mode: selectedRrMatchMode.value === 'home_away' ? 'home_away' : 'single',
          rr_standings_mode: selectedRrStandingsMode.value === 'wins' ? 'wins' : 'goals',
        }
        : {}),
    }
    const { data } = await api.patch(`/admin/tournaments/${selected.value.id}`, payload)
    const tournament = data.tournament || selected.value
    selected.value = { ...selected.value, ...tournament }
    selectedStartsAtInput.value = toDatetimeLocalValue(tournament.starts_at)
    selectedDayComment.value = String(tournament.day_comment || '')
    selectedRrMatchMode.value = String(tournament.rr_match_mode || 'single')
    selectedRrStandingsMode.value = String(tournament.rr_standings_mode || 'goals')
    const idx = tournaments.value.findIndex((t) => t.id === selected.value.id)
    if (idx !== -1) tournaments.value[idx] = { ...tournaments.value[idx], ...tournament }
    success('Meta tournoi mise a jour')
  } catch (e) {
    toastError(e.response?.data?.error || 'Erreur')
  }
  savingMeta.value = false
}

function statusVariant(s) {
  return { live: 'green', completed: 'blue', archived: 'muted', draft: 'amber', cancelled: 'red' }[s] ?? 'muted'
}

function statusLabel(s) {
  return { live: 'En cours', completed: 'Terminé', archived: 'Archivé', draft: 'Brouillon', cancelled: 'Annulé' }[s] ?? s
}

function formatLabel(f) {
  return {
    single_elimination: 'Élimination simple',
    double_elimination: 'Double élimination',
    round_robin: 'Round Robin',
    groups_knockout: 'Groupes + Finales',
  }[f] ?? f
}

function rrMatchModeLabel(mode) {
  return mode === 'home_away' ? 'Aller / Retour' : 'Match simple'
}

function rrStandingsModeLabel(mode) {
  return mode === 'wins' ? 'Classement: victoires' : 'Classement: points + buts'
}

const rrPairRows = computed(() => {
  const pairs = new Map()
  for (const m of matches.value) {
    const p1 = String(m.p1_id ?? '')
    const p2 = String(m.p2_id ?? '')
    const key = p1 && p2 ? [p1, p2].sort().join('||') : `solo-${m.id}`
    if (!pairs.has(key)) pairs.set(key, [])
    pairs.get(key).push(m)
  }
  return [...pairs.values()]
    .map(pair => pair.slice().sort((a, b) => (a.round_no ?? 0) - (b.round_no ?? 0)))
    .sort((a, b) => (a[0]?.id ?? 0) - (b[0]?.id ?? 0))
    .map(pair => {
      const aller = pair[0] || null
      const retour = pair[1] || null
      return {
        nameA: aller?.p1_name || aller?.p1_id || 'TBD',
        nameB: aller?.p2_name || aller?.p2_id || 'TBD',
        idA: aller?.p1_id,
        idB: aller?.p2_id,
        aller,
        retour,
      }
    })
})

function normalizeMatches(rawMatches, format) {
  // Tournoi membre : affiche le player_id. Tournoi ouvert (noms libres,
  // sans player_id) : conserve le nom car le fallback retient p1_name.
  return (rawMatches || []).map((m) => {
    const roundNo = Number(m.round_no ?? m.roundNo ?? 0)
    return {
      ...m,
      round_no: roundNo,
      slot_no: Number(m.slot_no ?? m.slotNo ?? 0),
      p1_id: m.p1_id ?? m.p1_participant_id ?? null,
      p2_id: m.p2_id ?? m.p2_participant_id ?? null,
      p1_name: m.p1_player_id || m.p1_name,
      p2_name: m.p2_player_id || m.p2_name,
      winner_name: m.winner_player_id || m.winner_name,
      score1: m.score1 ?? m.score_p1 ?? null,
      score2: m.score2 ?? m.score_p2 ?? null,
      bracket_side: normalizeBracketSide(m.bracket_side, format, roundNo),
    }
  })
}

function normalizeBracketSide(raw, format, roundNo) {
  const side = String(raw || '').trim().toUpperCase()
  if (side === 'W' || side === 'WB') return 'W'
  if (side === 'L' || side === 'LB') return 'L'
  if (side === 'GF' || side === 'FINAL' || side === 'GRAND_FINAL') return 'GF'
  if (side === 'G' || side === 'GROUP') return 'G'

  if (!side && format === 'double_elimination') {
    if (roundNo >= 20) return 'GF'
    if (roundNo >= 10) return 'L'
    return 'W'
  }

  if (!side && format === 'groups_knockout') {
    if (roundNo >= 100) return 'W'
  }

  return side || 'W'
}

function groupLabel(groupNo) {
  const n = Number(groupNo)
  if (!Number.isFinite(n) || n < 0) return '?'
  return String.fromCharCode(65 + n)
}

function isMatchCompleted(match) {
  const status = String(match?.status || '').toLowerCase()
  if (status === 'completed') return true
  const hasScore1 = match?.score1 !== null && match?.score1 !== undefined && match?.score1 !== '' && Number.isFinite(Number(match.score1))
  const hasScore2 = match?.score2 !== null && match?.score2 !== undefined && match?.score2 !== '' && Number.isFinite(Number(match.score2))
  return hasScore1 && hasScore2
}

function toInt(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function winOf(s) {
  return toInt(s.w ?? s.wins)
}

function drawOf(s) {
  return toInt(s.d ?? s.draws)
}

function lossOf(s) {
  return toInt(s.l ?? s.losses)
}

function bfOf(s) {
  return toInt(s.bf ?? s.goals_for)
}

function bcOf(s) {
  return toInt(s.bc ?? s.goals_against)
}

function diffOf(s) {
  const explicit = s.diff
  if (explicit !== undefined && explicit !== null && explicit !== '') return toInt(explicit)
  return bfOf(s) - bcOf(s)
}

function ptsOf(s) {
  return toInt(s.pts ?? s.points)
}

function playedOf(s) {
  const explicit = s.played
  if (explicit !== undefined && explicit !== null && explicit !== '') return toInt(explicit)
  return winOf(s) + drawOf(s) + lossOf(s)
}

// Feuille PDF commune à toutes les pages tournois (utils/tournamentSheet).
async function printTournamentResults() {
  if (!selected.value) return
  printing.value = true
  try {
    const ok = await openTournamentSheet({
      tournament: selected.value,
      game: 'efootball',
      matches: matches.value,
      rrStandings: rrStandings.value,
      groupStandings: groupStandings.value,
      logoPath: mediaUrl(site.settings.brand.logo),
    })
    if (!ok) toastError('Popup bloquée. Autorise les popups pour télécharger les résultats.')
  } catch (_) {
    toastError('Erreur lors de la génération du document')
  } finally {
    printing.value = false
  }
}
</script>

<style scoped>
.admin-tournois-wrap {
  width: 100%;
}

.admin-tournois-wrap :deep(.card) {
  transition: transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease;
}

.admin-tournois-wrap :deep(.card:hover) {
  transform: translateY(-1px);
  box-shadow: 0 12px 26px rgba(2, 6, 23, 0.2);
  border-color: color-mix(in srgb, var(--border) 68%, var(--blue) 32%);
}

.sidebar-scroll {
  max-height: min(70vh, 680px);
  overflow: auto;
}

.admin-actions {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.5rem;
  width: 100%;
}

.bracket-shell {
  overflow-x: auto;
  overflow-y: visible;
  -webkit-overflow-scrolling: touch;
}

.bracket-shell :deep(.bracket-lanes) {
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 12px;
  background: color-mix(in srgb, var(--panel) 84%, transparent);
}

.group-table-scroll {
  width: 100%;
  overflow-x: auto;
}

.group-table-scroll :deep(table) {
  min-width: 560px;
}

.member-picker {
  /* plusieurs colonnes : la liste des joueurs prend moins de hauteur */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  align-content: start;
  max-height: 190px;
  overflow: auto;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 12px;
  background: color-mix(in srgb, var(--panel) 84%, transparent);
  padding: 0.35rem;
}

.member-picker-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: 10px;
  font-size: 0.92rem;
  cursor: pointer;
}

.member-picker-item:hover {
  background: color-mix(in srgb, var(--panel) 62%, var(--blue) 38%);
}


@media (min-width: 1024px) {
  .admin-tournois-wrap {
    max-width: none;
    padding: clamp(14px, 2.1vw, 30px);
  }
}

@media (min-width: 640px) {
  .admin-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    width: auto;
  }
}


@media (max-width: 640px) {
  .admin-tournois-wrap :deep(.card) {
    padding: 0.8rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .reveal {
    animation: none !important;
  }

  .admin-tournois-wrap :deep(.card) {
    transition: none !important;
  }
}

/* En-tête : choix du tournoi */
.at-pick { width: auto; min-width: 15rem; max-width: 22rem; }
/* Création sur toute la largeur */
.at-create { margin-bottom: 1rem; }
.at-create-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: .75rem; }
.at-create-head h2 { margin: 0; font-family: var(--font-title); font-size: 1.2rem; font-weight: 700; }
.at-form { display: grid; gap: .75rem 1rem; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); align-items: end; }
.at-create-btn { min-height: 2.5rem; }
/* Liste des tournois */
.at-count { font-size: .8rem; font-weight: 600; color: var(--muted); padding: .15rem .6rem; border-radius: 999px; background: var(--input); }
.at-list { max-height: min(70vh, 720px); overflow-y: auto; }
.at-row { width: 100%; border: 0; background: transparent; text-align: left; cursor: pointer; font: inherit; }
.at-row:hover { background: rgba(var(--accent-rgb), .06); }
.at-empty { display: flex; flex-direction: column; align-items: center; gap: .75rem; padding: 2.5rem 1rem; color: var(--muted); text-align: center; }
.at-empty p { margin: 0; }
@media (max-width: 640px) {
  .at-pick { flex: 1; min-width: 0; max-width: none; }
}
</style>
