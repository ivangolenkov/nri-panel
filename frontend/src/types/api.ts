export type Visibility = 'ALL' | 'OWNER_AND_GM' | 'OTHERS_AND_GM' | 'GM_ONLY';

export type EffectKind = 'BUFF' | 'DEBUFF' | 'NEUTRAL';

export type QuestStatus = 'ACTIVE' | 'COMPLETED' | 'FAILED';

export type StatName = 'strength' | 'agility' | 'magic';

export type UserRole = 'GM' | 'PLAYER';

export type RollKind = 'DICE' | 'RANGE';

export type RelationTargetKind = 'NPC' | 'FACTION';

export interface Relation {
  id: string;
  kind: RelationTargetKind;
  name: string;
  comment: string;
  value: number;
  isGlobal: boolean;
  characterId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePlayerRelationPayload {
  kind?: RelationTargetKind;
  name: string;
  comment?: string;
  value?: number;
}

export interface UpdatePlayerRelationPayload {
  kind?: RelationTargetKind;
  name?: string;
  comment?: string;
  value?: number;
}

export interface CreateGmRelationPayload {
  kind?: RelationTargetKind;
  name: string;
  comment?: string;
  value?: number;
  isGlobal?: boolean;
  characterId?: string | null;
}

export interface UpdateGmRelationPayload {
  kind?: RelationTargetKind;
  name?: string;
  comment?: string;
  value?: number;
  isGlobal?: boolean;
  characterId?: string | null;
}

export interface DiceRoll {
  id: string;
  rollerRole: UserRole;
  characterId: string | null;
  rollerName: string;
  kind: RollKind;
  formula: string;
  results: number[];
  modifier: number;
  total: number;
  isPrivate: boolean;
  label: string;
  createdAt: string;
}

export interface CreateDiceRollPayload {
  kind: 'DICE';
  sides: number;
  count?: number;
  modifier?: number;
  isPrivate?: boolean;
  label?: string;
}

export interface CreateRangeRollPayload {
  kind: 'RANGE';
  min: number;
  max: number;
  isPrivate?: boolean;
  label?: string;
}

export type CreateRollPayload = CreateDiceRollPayload | CreateRangeRollPayload;

export interface Skill {
  id: string;
  characterId: string;
  name: string;
  description: string;
  level: number;
}

export interface Spell {
  id: string;
  characterId: string;
  name: string;
  description: string;
}

export interface StatusEffect {
  id: string;
  characterId: string;
  name: string;
  description: string;
  kind: EffectKind;
  duration: string | null;
}

export interface InventoryItem {
  id: string;
  characterId: string;
  name: string;
  quantity: number;
  description: string;
}

export interface CharacterNote {
  id: string;
  characterId: string;
  title: string;
  content: string;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerNote {
  id: string;
  characterId: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface Character {
  id: string;
  name: string;
  avatarUrl: string | null;
  accessToken?: string;
  level: number;
  strength: number;
  agility: number;
  magic: number;
  unspentStatPoints: number;
  createdAt: string;
  updatedAt: string;
  skills: Skill[];
  spells: Spell[];
  statusEffects: StatusEffect[];
  inventory: InventoryItem[];
  notes: CharacterNote[];
  playerNotes: PlayerNote[];
}

export interface GmCharacter extends Character {
  accessToken: string;
}

export interface PartyMember {
  id: string;
  name: string;
  avatarUrl: string | null;
  level: number;
  statusEffects: StatusEffect[];
  notes: CharacterNote[];
  relations?: Relation[];
}

export interface QuestStep {
  id: string;
  questId: string;
  sortOrder: number;
  title: string;
  status: QuestStatus;
  isHidden?: boolean;
}

export interface GmQuestStep extends QuestStep {
  isHidden: boolean;
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  status: QuestStatus;
  isGlobal: boolean;
  createdAt: string;
  updatedAt: string;
  steps: QuestStep[];
  characterIds?: string[];
}

export interface GmQuest extends Quest {
  steps: GmQuestStep[];
  characterIds: string[];
}

export type PlayerQuest = Quest;

export type SseEvent =
  | { type: 'CONNECTED'; role: UserRole }
  | { type: 'CHARACTER_UPDATED'; characterId: string }
  | { type: 'QUESTS_UPDATED' }
  | { type: 'RELATIONS_UPDATED' }
  | { type: 'ROLLS_UPDATED' }
  | { type: 'CALL_UPDATED' }
  | { type: 'SESSION_RESTORED' }
  | { type: 'ACCESS_REVOKED' };

export interface ActiveRecorderInfo {
  identity: string;
  displayName: string;
}

export interface CallStatus {
  enabled: boolean;
  isActive: boolean;
  participantCount: number;
  roomName: string | null;
  pinnedIdentity: string | null;
  activeRecorders: ActiveRecorderInfo[];
}

export interface CallTokenResponse {
  url: string;
  token: string;
  roomName: string;
  identity: string;
  displayName: string;
  isModerator: boolean;
  expiresAt: string;
}

export interface CallParticipantMetadata {
  role: UserRole;
  characterId: string | null;
  avatarUrl: string | null;
}

export interface SessionSnapshotCharacter {
  id: string;
  name: string;
  accessToken: string;
  level: number;
  strength: number;
  agility: number;
  magic: number;
  unspentStatPoints: number;
  avatarDataUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
  skills: Array<{
    id: string;
    name: string;
    description?: string;
    level: number;
  }>;
  spells: Array<{
    id: string;
    name: string;
    description?: string;
  }>;
  statusEffects: Array<{
    id: string;
    name: string;
    description?: string;
    kind: EffectKind;
    duration?: string | null;
  }>;
  inventory: Array<{
    id: string;
    name: string;
    quantity: number;
    description?: string;
  }>;
  notes: Array<{
    id: string;
    title: string;
    content?: string;
    visibility: Visibility;
    createdAt?: string;
    updatedAt?: string;
  }>;
  playerNotes: Array<{
    id: string;
    title: string;
    content?: string;
    createdAt?: string;
    updatedAt?: string;
  }>;
}

export interface SessionSnapshotQuest {
  id: string;
  title: string;
  description?: string;
  status: QuestStatus;
  isGlobal: boolean;
  createdAt?: string;
  updatedAt?: string;
  characterIds?: string[];
  steps: Array<{
    id: string;
    sortOrder: number;
    title: string;
    status: QuestStatus;
    isHidden: boolean;
  }>;
}

export interface SessionSnapshotDiceRoll {
  id: string;
  rollerRole: UserRole;
  characterId?: string | null;
  rollerName: string;
  kind: RollKind;
  formula: string;
  results: number[];
  modifier: number;
  total: number;
  isPrivate: boolean;
  label?: string;
  createdAt?: string;
}

export interface SessionSnapshotRelation {
  id: string;
  kind: RelationTargetKind;
  name: string;
  comment?: string;
  value: number;
  isGlobal: boolean;
  characterId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SessionSnapshot {
  version: 1;
  exportedAt?: string;
  characters: SessionSnapshotCharacter[];
  quests: SessionSnapshotQuest[];
  diceRolls?: SessionSnapshotDiceRoll[];
  relations?: SessionSnapshotRelation[];
}

export interface RestoreSessionResult {
  restored: true;
  counts: {
    characters: number;
    quests: number;
    diceRolls: number;
    relations?: number;
    avatars: number;
  };
}

export interface SpendStatPayload {
  stat: StatName;
}

export interface CreatePlayerNotePayload {
  title: string;
  content?: string;
}

export interface UpdatePlayerNotePayload {
  title?: string;
  content?: string;
}

export interface CreateCharacterPayload {
  name: string;
  level?: number;
  strength?: number;
  agility?: number;
  magic?: number;
  unspentStatPoints?: number;
}

export interface UpdateCharacterPayload {
  name?: string;
  level?: number;
  strength?: number;
  agility?: number;
  magic?: number;
  unspentStatPoints?: number;
}

export interface CreateSkillPayload {
  name: string;
  description?: string;
  level?: number;
}

export interface UpdateSkillPayload {
  name?: string;
  description?: string;
  level?: number;
}

export interface CreateSpellPayload {
  name: string;
  description?: string;
}

export interface UpdateSpellPayload {
  name?: string;
  description?: string;
}

export interface CreateStatusEffectPayload {
  name: string;
  description?: string;
  kind?: EffectKind;
  duration?: string | null;
}

export interface UpdateStatusEffectPayload {
  name?: string;
  description?: string;
  kind?: EffectKind;
  duration?: string | null;
}

export interface CreateInventoryItemPayload {
  name: string;
  quantity?: number;
  description?: string;
}

export interface UpdateInventoryItemPayload {
  name?: string;
  quantity?: number;
  description?: string;
}

export interface CreateCharacterNotePayload {
  title: string;
  content?: string;
  visibility?: Visibility;
}

export interface UpdateCharacterNotePayload {
  title?: string;
  content?: string;
  visibility?: Visibility;
}

export interface UpdateNoteVisibilityPayload {
  visibility: Visibility;
}

export interface CreateQuestPayload {
  title: string;
  description?: string;
  status?: QuestStatus;
  isGlobal?: boolean;
  characterIds?: string[];
}

export interface UpdateQuestPayload {
  title?: string;
  description?: string;
  status?: QuestStatus;
  isGlobal?: boolean;
  characterIds?: string[];
}

export interface CreateQuestStepPayload {
  title: string;
  status?: QuestStatus;
  isHidden?: boolean;
  sortOrder?: number;
}

export interface UpdateQuestStepPayload {
  title?: string;
  status?: QuestStatus;
  isHidden?: boolean;
  sortOrder?: number;
}

export interface ReorderQuestStepsPayload {
  stepIds: string[];
}
