import {
  EffectKind,
  QuestStatus,
  RelationTargetKind,
  RollKind,
  Visibility,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  Equals,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class SnapshotSkillDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  level!: number;
}

export class SnapshotSpellDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class SnapshotStatusEffectDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(EffectKind)
  kind!: EffectKind;

  @IsOptional()
  @IsString()
  duration?: string | null;
}

export class SnapshotInventoryItemDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsInt()
  quantity!: number;

  @IsOptional()
  @IsString()
  description?: string;
}

export class SnapshotCharacterNoteDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsEnum(Visibility)
  visibility!: Visibility;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @IsOptional()
  @IsISO8601()
  updatedAt?: string;
}

export class SnapshotPlayerNoteDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  content?: string;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @IsOptional()
  @IsISO8601()
  updatedAt?: string;
}

export class SnapshotCharacterDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  accessToken!: string;

  @IsInt()
  level!: number;

  @IsInt()
  strength!: number;

  @IsInt()
  agility!: number;

  @IsInt()
  magic!: number;

  @IsInt()
  unspentStatPoints!: number;

  @IsOptional()
  @IsString()
  avatarDataUrl?: string | null;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @IsOptional()
  @IsISO8601()
  updatedAt?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotSkillDto)
  skills!: SnapshotSkillDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotSpellDto)
  spells!: SnapshotSpellDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotStatusEffectDto)
  statusEffects!: SnapshotStatusEffectDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotInventoryItemDto)
  inventory!: SnapshotInventoryItemDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotCharacterNoteDto)
  notes!: SnapshotCharacterNoteDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotPlayerNoteDto)
  playerNotes!: SnapshotPlayerNoteDto[];
}

export class SnapshotQuestStepDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsInt()
  sortOrder!: number;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsEnum(QuestStatus)
  status!: QuestStatus;

  @IsBoolean()
  isHidden!: boolean;
}

export class SnapshotQuestDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(QuestStatus)
  status!: QuestStatus;

  @IsBoolean()
  isGlobal!: boolean;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @IsOptional()
  @IsISO8601()
  updatedAt?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  characterIds?: string[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotQuestStepDto)
  steps!: SnapshotQuestStepDto[];
}

export class SnapshotDiceRollDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsIn(['GM', 'PLAYER'])
  rollerRole!: 'GM' | 'PLAYER';

  @IsOptional()
  @IsString()
  characterId?: string | null;

  @IsString()
  @IsNotEmpty()
  rollerName!: string;

  @IsEnum(RollKind)
  kind!: RollKind;

  @IsString()
  @IsNotEmpty()
  formula!: string;

  @IsArray()
  @IsInt({ each: true })
  results!: number[];

  @IsInt()
  modifier!: number;

  @IsInt()
  total!: number;

  @IsBoolean()
  isPrivate!: boolean;

  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;
}

export class SnapshotRelationDto {
  @IsString()
  @IsNotEmpty()
  id!: string;

  @IsEnum(RelationTargetKind)
  kind!: RelationTargetKind;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  comment?: string;

  @IsInt()
  value!: number;

  @IsBoolean()
  isGlobal!: boolean;

  @IsOptional()
  @IsString()
  characterId?: string | null;

  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @IsOptional()
  @IsISO8601()
  updatedAt?: string;
}

export class ImportSessionDto {
  @Equals(1, { message: 'Unsupported session snapshot version (expected 1)' })
  version!: 1;

  @IsOptional()
  @IsISO8601()
  exportedAt?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotCharacterDto)
  characters!: SnapshotCharacterDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotQuestDto)
  quests!: SnapshotQuestDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotDiceRollDto)
  diceRolls?: SnapshotDiceRollDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SnapshotRelationDto)
  relations?: SnapshotRelationDto[];
}
