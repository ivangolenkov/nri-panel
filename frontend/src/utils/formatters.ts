import type {
  EffectKind,
  QuestStatus,
  RelationTargetKind,
  StatName,
  Visibility,
} from '../types/api';

export const VISIBILITY_LABELS: Record<Visibility, string> = {
  ALL: 'Видно всем',
  OWNER_AND_GM: 'Только вам и ГМ',
  OTHERS_AND_GM: 'Скрыто от владельца',
  GM_ONLY: 'Только ГМ',
};

export const GM_VISIBILITY_LABELS: Record<Visibility, string> = {
  ALL: 'Видно всем',
  OWNER_AND_GM: 'Владельцу и ГМ',
  OTHERS_AND_GM: 'Другим игрокам и ГМ (скрыто от владельца)',
  GM_ONLY: 'Только ГМ',
};

export const EFFECT_KIND_LABELS: Record<EffectKind, string> = {
  BUFF: 'Усиление',
  DEBUFF: 'Ослабление',
  NEUTRAL: 'Нейтральный',
};

export const STAT_LABELS: Record<StatName, string> = {
  strength: 'Сила',
  agility: 'Ловкость',
  magic: 'Магия',
};

export const QUEST_STATUS_LABELS: Record<QuestStatus, string> = {
  ACTIVE: 'Активный',
  COMPLETED: 'Выполнен',
  FAILED: 'Провален',
};

export const QUEST_STEP_STATUS_LABELS: Record<QuestStatus, string> = {
  ACTIVE: 'В процессе',
  COMPLETED: 'Выполнен',
  FAILED: 'Провален',
};

export const RELATION_KIND_LABELS: Record<RelationTargetKind, string> = {
  NPC: 'Персонаж',
  FACTION: 'Фракция',
};

export function relationKindBadgeClasses(kind: RelationTargetKind): string {
  switch (kind) {
    case 'NPC':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
    case 'FACTION':
      return 'border-purple-500/40 bg-purple-500/15 text-purple-300';
  }
}

export function formatRelationValue(value: number): string {
  if (value > 0) {
    return `+${value}`;
  }
  return String(value);
}

export function relationAttitudeLabel(value: number): string {
  if (value > 0) {
    return 'Дружелюбные';
  }
  if (value < 0) {
    return 'Враждебные';
  }
  return 'Нейтральные';
}

export function relationValueBadgeClasses(value: number): string {
  if (value > 0) {
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  }
  if (value < 0) {
    return 'border-rose-500/40 bg-rose-500/15 text-rose-300';
  }
  return 'border-slate-600/80 bg-slate-800/90 text-slate-300';
}

export function effectBadgeClasses(kind: EffectKind): string {
  switch (kind) {
    case 'BUFF':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25';
    case 'DEBUFF':
      return 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25';
    case 'NEUTRAL':
      return 'border-slate-600/70 bg-slate-800/90 text-slate-300 hover:bg-slate-700/80';
  }
}

export function effectDetailCardClasses(kind: EffectKind): string {
  switch (kind) {
    case 'BUFF':
      return 'border-emerald-500/30 bg-emerald-950/30';
    case 'DEBUFF':
      return 'border-rose-500/30 bg-rose-950/30';
    case 'NEUTRAL':
      return 'border-slate-700 bg-slate-800/70';
  }
}

export function visibilityBadgeClasses(visibility: Visibility): string {
  switch (visibility) {
    case 'ALL':
      return 'border-sky-500/40 bg-sky-500/15 text-sky-300';
    case 'OWNER_AND_GM':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
    case 'OTHERS_AND_GM':
      return 'border-purple-500/40 bg-purple-500/15 text-purple-300';
    case 'GM_ONLY':
      return 'border-slate-600 bg-slate-800 text-slate-300';
  }
}

/**
 * Formats a character skill label according to player UI rules:
 * level === 0 -> name only; level > 0 -> "name +N"; level < 0 -> "name -N".
 */
export function formatPlayerSkillLabel(name: string, level: number): string {
  if (level === 0) {
    return name;
  }
  if (level > 0) {
    return `${name} +${level}`;
  }
  return `${name} ${level}`;
}

/**
 * Returns the localized Russian label for a CharacterNote visibility level.
 */
export function formatVisibilityLabel(visibility: Visibility): string {
  return VISIBILITY_LABELS[visibility];
}

/**
 * Returns up to two uppercase initials for a character avatar placeholder.
 */
export function getCharacterInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (words.length === 0) {
    return '?';
  }

  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }

  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Formats a skill level for the GM editor where 0 is always shown explicitly.
 */
export function formatGmSkillLevel(level: number): string {
  if (level > 0) {
    return `+${level}`;
  }
  return String(level);
}

/**
 * Returns semantic color classes for GM skill level badge.
 */
export function gmSkillLevelClasses(level: number): string {
  if (level > 0) {
    return 'text-emerald-300';
  }
  if (level < 0) {
    return 'text-rose-300';
  }
  return 'text-slate-500';
}

const ruDateTimeFormatter = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
});

/**
 * Formats an ISO timestamp in ru-RU locale with safe fallback.
 */
export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return ruDateTimeFormatter.format(date);
}

/**
 * Parses an integer from an input value (string or number from Vue v-model on type="number").
 * Allows negative and zero integers; returns null for blanks or non-integers.
 */
export function parseIntegerInput(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) ? raw : null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : null;
}
