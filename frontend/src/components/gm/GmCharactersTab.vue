<script setup lang="ts">
import { ref } from 'vue';
import { useGmStore } from '../../stores/gm';
import GmCharacterHeader from './GmCharacterHeader.vue';
import GmCharacterSidebar from './GmCharacterSidebar.vue';
import GmEffectsEditor from './GmEffectsEditor.vue';
import GmInventoryEditor from './GmInventoryEditor.vue';
import GmNotesEditor from './GmNotesEditor.vue';
import GmPlayerNotebookReadonly from './GmPlayerNotebookReadonly.vue';
import GmSkillsEditor from './GmSkillsEditor.vue';
import GmSpellsEditor from './GmSpellsEditor.vue';
import GmStatsEditor from './GmStatsEditor.vue';

const gmStore = useGmStore();

const firstCharName = ref('');

async function submitFirstCharacter(): Promise<void> {
  const name = firstCharName.value.trim();
  if (!name || gmStore.mutating) {
    return;
  }

  const created = await gmStore.createCharacter({ name });
  if (created) {
    firstCharName.value = '';
  }
}
</script>

<template>
  <div class="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
    <GmCharacterSidebar
      :characters="gmStore.characters"
      :selected-character-id="gmStore.selectedCharacter?.id ?? null"
      :mutating="gmStore.mutating"
      :create-character="gmStore.createCharacter"
      @select="gmStore.selectCharacter"
    />

    <div
      v-if="gmStore.selectedCharacter"
      class="space-y-5"
    >
      <GmCharacterHeader
        :character="gmStore.selectedCharacter"
        :mutating="gmStore.mutating"
        :uploading-avatar="gmStore.uploadingAvatar"
        @level-up="gmStore.levelUpCharacter(gmStore.selectedCharacter.id)"
        @regenerate-token="gmStore.regenerateToken(gmStore.selectedCharacter.id)"
        @delete-character="gmStore.deleteCharacter(gmStore.selectedCharacter.id)"
        @upload-avatar="(file) => gmStore.uploadAvatar(gmStore.selectedCharacter!.id, file)"
      />

      <GmStatsEditor
        :character="gmStore.selectedCharacter"
        :mutating="gmStore.mutating"
        :save-character="gmStore.updateCharacter"
      />

      <GmSkillsEditor
        :key="`skills-${gmStore.selectedCharacter.id}`"
        :skills="gmStore.selectedCharacter.skills"
        :mutating="gmStore.mutating"
        :create-skill="(payload) => gmStore.createSkill(gmStore.selectedCharacter!.id, payload)"
        :update-skill="(skillId, payload) => gmStore.updateSkill(gmStore.selectedCharacter!.id, skillId, payload)"
        :delete-skill="(skillId) => gmStore.deleteSkill(gmStore.selectedCharacter!.id, skillId)"
      />

      <GmSpellsEditor
        :key="`spells-${gmStore.selectedCharacter.id}`"
        :spells="gmStore.selectedCharacter.spells"
        :mutating="gmStore.mutating"
        :create-spell="(payload) => gmStore.createSpell(gmStore.selectedCharacter!.id, payload)"
        :update-spell="(spellId, payload) => gmStore.updateSpell(gmStore.selectedCharacter!.id, spellId, payload)"
        :delete-spell="(spellId) => gmStore.deleteSpell(gmStore.selectedCharacter!.id, spellId)"
      />

      <GmEffectsEditor
        :key="`effects-${gmStore.selectedCharacter.id}`"
        :effects="gmStore.selectedCharacter.statusEffects"
        :mutating="gmStore.mutating"
        :create-effect="(payload) => gmStore.createEffect(gmStore.selectedCharacter!.id, payload)"
        :update-effect="(effectId, payload) => gmStore.updateEffect(gmStore.selectedCharacter!.id, effectId, payload)"
        :delete-effect="(effectId) => gmStore.deleteEffect(gmStore.selectedCharacter!.id, effectId)"
      />

      <GmInventoryEditor
        :key="`inventory-${gmStore.selectedCharacter.id}`"
        :items="gmStore.selectedCharacter.inventory"
        :mutating="gmStore.mutating"
        :create-item="(payload) => gmStore.createInventoryItem(gmStore.selectedCharacter!.id, payload)"
        :update-item="(itemId, payload) => gmStore.updateInventoryItem(gmStore.selectedCharacter!.id, itemId, payload)"
        :delete-item="(itemId) => gmStore.deleteInventoryItem(gmStore.selectedCharacter!.id, itemId)"
      />

      <GmNotesEditor
        :key="`notes-${gmStore.selectedCharacter.id}`"
        :notes="gmStore.selectedCharacter.notes"
        :mutating="gmStore.mutating"
        :create-note="(payload) => gmStore.createNote(gmStore.selectedCharacter!.id, payload)"
        :update-note="(noteId, payload) => gmStore.updateNote(gmStore.selectedCharacter!.id, noteId, payload)"
        :update-visibility="(noteId, visibility) => gmStore.updateNoteVisibility(gmStore.selectedCharacter!.id, noteId, visibility)"
        :delete-note="(noteId) => gmStore.deleteNote(gmStore.selectedCharacter!.id, noteId)"
      />

      <GmPlayerNotebookReadonly
        :notes="gmStore.selectedCharacter.playerNotes"
      />
    </div>

    <section
      v-else
      class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/70 p-6 text-center sm:p-10"
    >
      <div class="w-full max-w-md">
        <h2 class="text-xl font-bold tracking-tight text-slate-100">
          Создать первого персонажа
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-slate-400">
          В базе данных пока нет персонажей. Создайте первого героя партии, чтобы настроить характеристики, выдать предметы и получить ссылку для игрока.
        </p>

        <form
          class="mt-6 space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4 text-left"
          @submit.prevent="submitFirstCharacter"
        >
          <div>
            <label
              for="first-character-name"
              class="block text-xs font-medium text-slate-300"
            >
              Имя персонажа
            </label>
            <input
              id="first-character-name"
              v-model="firstCharName"
              type="text"
              required
              placeholder="Например: Эльвира Следопыт"
              class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
            >
          </div>

          <button
            type="submit"
            :disabled="gmStore.mutating || firstCharName.trim().length === 0"
            class="min-h-11 w-full rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {{ gmStore.mutating ? 'Создание...' : 'Создать первого персонажа' }}
          </button>
        </form>
      </div>
    </section>
  </div>
</template>
