import { BadRequestException, Injectable } from '@nestjs/common';
import {
  EffectKind,
  QuestStatus,
  RelationTargetKind,
  RollKind,
  Visibility,
} from '@prisma/client';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { AvatarsService } from '../uploads/avatars.service';
import { ImportSessionDto } from './dto/import-session.dto';

export interface SessionSnapshotCharacter {
  id: string;
  name: string;
  accessToken: string;
  level: number;
  strength: number;
  agility: number;
  magic: number;
  unspentStatPoints: number;
  avatarDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
  skills: Array<{
    id: string;
    name: string;
    description: string;
    level: number;
  }>;
  spells: Array<{
    id: string;
    name: string;
    description: string;
  }>;
  statusEffects: Array<{
    id: string;
    name: string;
    description: string;
    kind: EffectKind;
    duration: string | null;
  }>;
  inventory: Array<{
    id: string;
    name: string;
    quantity: number;
    description: string;
  }>;
  notes: Array<{
    id: string;
    title: string;
    content: string;
    visibility: Visibility;
    createdAt: string;
    updatedAt: string;
  }>;
  playerNotes: Array<{
    id: string;
    title: string;
    content: string;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface SessionSnapshotQuest {
  id: string;
  title: string;
  description: string;
  status: QuestStatus;
  isGlobal: boolean;
  createdAt: string;
  updatedAt: string;
  characterIds: string[];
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
  rollerRole: 'GM' | 'PLAYER';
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

export interface SessionSnapshotRelation {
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

export interface SessionSnapshotV1 {
  version: 1;
  exportedAt: string;
  characters: SessionSnapshotCharacter[];
  quests: SessionSnapshotQuest[];
  diceRolls: SessionSnapshotDiceRoll[];
  relations: SessionSnapshotRelation[];
}

export interface RestoreSessionResult {
  restored: true;
  counts: {
    characters: number;
    quests: number;
    diceRolls: number;
    relations: number;
    avatars: number;
  };
}

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avatarsService: AvatarsService,
    private readonly eventsService: EventsService,
  ) {}

  async exportSession(): Promise<SessionSnapshotV1> {
    const [characters, quests, diceRolls, relations] = await Promise.all([
      this.prisma.character.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          skills: { orderBy: { id: 'asc' } },
          spells: { orderBy: { id: 'asc' } },
          statusEffects: { orderBy: { id: 'asc' } },
          inventory: { orderBy: { id: 'asc' } },
          notes: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
          playerNotes: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
        },
      }),
      this.prisma.quest.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          steps: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
          assignments: { orderBy: { characterId: 'asc' } },
        },
      }),
      this.prisma.diceRoll.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.relation.findMany({
        orderBy: [{ isGlobal: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    const snapshotCharacters: SessionSnapshotCharacter[] = await Promise.all(
      characters.map(async (char) => ({
        id: char.id,
        name: char.name,
        accessToken: char.accessToken,
        level: char.level,
        strength: char.strength,
        agility: char.agility,
        magic: char.magic,
        unspentStatPoints: char.unspentStatPoints,
        avatarDataUrl: await this.avatarsService.readAvatarAsDataUrl(
          char.avatarUrl,
        ),
        createdAt: char.createdAt.toISOString(),
        updatedAt: char.updatedAt.toISOString(),
        skills: char.skills.map((skill) => ({
          id: skill.id,
          name: skill.name,
          description: skill.description,
          level: skill.level,
        })),
        spells: char.spells.map((spell) => ({
          id: spell.id,
          name: spell.name,
          description: spell.description,
        })),
        statusEffects: char.statusEffects.map((effect) => ({
          id: effect.id,
          name: effect.name,
          description: effect.description,
          kind: effect.kind,
          duration: effect.duration,
        })),
        inventory: char.inventory.map((item) => ({
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          description: item.description,
        })),
        notes: char.notes.map((note) => ({
          id: note.id,
          title: note.title,
          content: note.content,
          visibility: note.visibility,
          createdAt: note.createdAt.toISOString(),
          updatedAt: note.updatedAt.toISOString(),
        })),
        playerNotes: char.playerNotes.map((note) => ({
          id: note.id,
          title: note.title,
          content: note.content,
          createdAt: note.createdAt.toISOString(),
          updatedAt: note.updatedAt.toISOString(),
        })),
      })),
    );

    const snapshotQuests: SessionSnapshotQuest[] = quests.map((quest) => ({
      id: quest.id,
      title: quest.title,
      description: quest.description,
      status: quest.status,
      isGlobal: quest.isGlobal,
      createdAt: quest.createdAt.toISOString(),
      updatedAt: quest.updatedAt.toISOString(),
      characterIds: quest.assignments.map((a) => a.characterId),
      steps: quest.steps.map((step) => ({
        id: step.id,
        sortOrder: step.sortOrder,
        title: step.title,
        status: step.status,
        isHidden: step.isHidden,
      })),
    }));

    const snapshotRolls: SessionSnapshotDiceRoll[] = diceRolls.map((roll) => ({
      id: roll.id,
      rollerRole: roll.rollerRole === 'GM' ? 'GM' : 'PLAYER',
      characterId: roll.characterId,
      rollerName: roll.rollerName,
      kind: roll.kind,
      formula: roll.formula,
      results: this.parseRollResults(roll.resultsJson, roll.total),
      modifier: roll.modifier,
      total: roll.total,
      isPrivate: roll.isPrivate,
      label: roll.label,
      createdAt: roll.createdAt.toISOString(),
    }));

    const snapshotRelations: SessionSnapshotRelation[] = relations.map(
      (relation) => ({
        id: relation.id,
        kind: relation.kind,
        name: relation.name,
        comment: relation.comment,
        value: relation.value,
        isGlobal: relation.isGlobal,
        characterId: relation.characterId,
        createdAt: relation.createdAt.toISOString(),
        updatedAt: relation.updatedAt.toISOString(),
      }),
    );

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      characters: snapshotCharacters,
      quests: snapshotQuests,
      diceRolls: snapshotRolls,
      relations: snapshotRelations,
    };
  }

  async importSession(dto: ImportSessionDto): Promise<RestoreSessionResult> {
    const diceRolls = dto.diceRolls ?? [];
    const relations = dto.relations ?? [];
    this.validateSnapshotConsistency(dto, diceRolls, relations);

    // Phase 1: Decode and validate all avatars in memory before touching disk or DB.
    const processedAvatarBuffers = new Map<string, Buffer>();
    for (const char of dto.characters) {
      if (char.avatarDataUrl) {
        const buffer = await this.avatarsService.decodeAndValidateAvatarDataUrl(
          char.avatarDataUrl,
        );
        processedAvatarBuffers.set(char.id, buffer);
      }
    }

    // Phase 2: Write validated avatar files to UPLOAD_DIR, tracking them for rollback on DB error.
    const newAvatarUrlByCharId = new Map<string, string>();
    const writtenAvatarUrls: string[] = [];
    try {
      for (const [charId, buffer] of processedAvatarBuffers.entries()) {
        const avatarUrl = await this.avatarsService.writeProcessedAvatar(
          charId,
          buffer,
        );
        newAvatarUrlByCharId.set(charId, avatarUrl);
        writtenAvatarUrls.push(avatarUrl);
      }
    } catch (error) {
      await this.cleanupAvatarFiles(writtenAvatarUrls);
      throw error;
    }

    const existingCharacters = await this.prisma.character.findMany({
      select: { id: true, avatarUrl: true },
    });
    const oldAvatarUrls = existingCharacters
      .map((char) => char.avatarUrl)
      .filter((url): url is string => Boolean(url));

    // Phase 3: Atomically replace the entire database state in a single transaction.
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.relation.deleteMany();
        await tx.diceRoll.deleteMany();
        await tx.questAssignment.deleteMany();
        await tx.questStep.deleteMany();
        await tx.quest.deleteMany();
        await tx.character.deleteMany();

        for (const char of dto.characters) {
          await tx.character.create({
            data: {
              id: char.id,
              name: char.name,
              accessToken: char.accessToken,
              level: char.level,
              strength: char.strength,
              agility: char.agility,
              magic: char.magic,
              unspentStatPoints: char.unspentStatPoints,
              avatarUrl: newAvatarUrlByCharId.get(char.id) ?? null,
              createdAt: this.parseDate(char.createdAt),
              updatedAt: this.parseDate(char.updatedAt),
              skills: {
                create: char.skills.map((skill) => ({
                  id: skill.id,
                  name: skill.name,
                  description: skill.description ?? '',
                  level: skill.level,
                })),
              },
              spells: {
                create: char.spells.map((spell) => ({
                  id: spell.id,
                  name: spell.name,
                  description: spell.description ?? '',
                })),
              },
              statusEffects: {
                create: char.statusEffects.map((effect) => ({
                  id: effect.id,
                  name: effect.name,
                  description: effect.description ?? '',
                  kind: effect.kind,
                  duration: effect.duration ?? null,
                })),
              },
              inventory: {
                create: char.inventory.map((item) => ({
                  id: item.id,
                  name: item.name,
                  quantity: item.quantity,
                  description: item.description ?? '',
                })),
              },
              notes: {
                create: char.notes.map((note) => ({
                  id: note.id,
                  title: note.title,
                  content: note.content ?? '',
                  visibility: note.visibility,
                  createdAt: this.parseDate(note.createdAt),
                  updatedAt: this.parseDate(note.updatedAt),
                })),
              },
              playerNotes: {
                create: char.playerNotes.map((note) => ({
                  id: note.id,
                  title: note.title,
                  content: note.content ?? '',
                  createdAt: this.parseDate(note.createdAt),
                  updatedAt: this.parseDate(note.updatedAt),
                })),
              },
            },
          });
        }

        for (const quest of dto.quests) {
          const uniqueCharIds = Array.from(new Set(quest.characterIds ?? []));
          await tx.quest.create({
            data: {
              id: quest.id,
              title: quest.title,
              description: quest.description ?? '',
              status: quest.status,
              isGlobal: quest.isGlobal,
              createdAt: this.parseDate(quest.createdAt),
              updatedAt: this.parseDate(quest.updatedAt),
              steps: {
                create: quest.steps.map((step) => ({
                  id: step.id,
                  sortOrder: step.sortOrder,
                  title: step.title,
                  status: step.status,
                  isHidden: step.isHidden,
                })),
              },
              assignments: {
                create: uniqueCharIds.map((characterId) => ({
                  characterId,
                })),
              },
            },
          });
        }

        for (const roll of diceRolls) {
          await tx.diceRoll.create({
            data: {
              id: roll.id,
              rollerRole: roll.rollerRole,
              characterId: roll.characterId ?? null,
              rollerName: roll.rollerName,
              kind: roll.kind,
              formula: roll.formula,
              resultsJson: JSON.stringify(roll.results),
              modifier: roll.modifier,
              total: roll.total,
              isPrivate: roll.isPrivate,
              label: roll.label ?? '',
              createdAt: this.parseDate(roll.createdAt),
            },
          });
        }

        for (const relation of relations) {
          await tx.relation.create({
            data: {
              id: relation.id,
              kind: relation.kind,
              name: relation.name,
              comment: relation.comment ?? '',
              value: relation.value,
              isGlobal: relation.isGlobal,
              characterId: relation.isGlobal
                ? null
                : (relation.characterId ?? null),
              createdAt: this.parseDate(relation.createdAt),
              updatedAt: this.parseDate(relation.updatedAt),
            },
          });
        }
      });
    } catch (error) {
      await this.cleanupAvatarFiles(writtenAvatarUrls);
      throw error;
    }

    // Phase 4: Remove obsolete avatar files and reconcile/notify active SSE clients.
    await this.cleanupAvatarFiles(oldAvatarUrls);

    const restoredTokenMap = new Map<string, string>();
    for (const char of dto.characters) {
      restoredTokenMap.set(char.accessToken, char.id);
    }
    this.eventsService.reconcilePlayerSessions(restoredTokenMap);
    this.eventsService.emitSessionRestored();

    return {
      restored: true,
      counts: {
        characters: dto.characters.length,
        quests: dto.quests.length,
        diceRolls: diceRolls.length,
        relations: relations.length,
        avatars: writtenAvatarUrls.length,
      },
    };
  }

  private validateSnapshotConsistency(
    dto: ImportSessionDto,
    diceRolls: NonNullable<ImportSessionDto['diceRolls']>,
    relations: NonNullable<ImportSessionDto['relations']>,
  ): void {
    const characterIds = new Set<string>();
    const accessTokens = new Set<string>();
    const skillIds = new Set<string>();
    const spellIds = new Set<string>();
    const effectIds = new Set<string>();
    const inventoryIds = new Set<string>();
    const noteIds = new Set<string>();
    const playerNoteIds = new Set<string>();

    for (const char of dto.characters) {
      if (char.accessToken.trim().length === 0) {
        throw new BadRequestException(
          `Character "${char.id}" has an empty accessToken`,
        );
      }
      this.assertUnique(characterIds, char.id, 'character id');
      this.assertUnique(accessTokens, char.accessToken, 'character accessToken');

      for (const skill of char.skills) {
        this.assertUnique(skillIds, skill.id, 'skill id');
      }
      for (const spell of char.spells) {
        this.assertUnique(spellIds, spell.id, 'spell id');
      }
      for (const effect of char.statusEffects) {
        this.assertUnique(effectIds, effect.id, 'statusEffect id');
      }
      for (const item of char.inventory) {
        this.assertUnique(inventoryIds, item.id, 'inventory item id');
      }
      for (const note of char.notes) {
        this.assertUnique(noteIds, note.id, 'characterNote id');
      }
      for (const note of char.playerNotes) {
        this.assertUnique(playerNoteIds, note.id, 'playerNote id');
      }
    }

    const questIds = new Set<string>();
    const stepIds = new Set<string>();
    for (const quest of dto.quests) {
      this.assertUnique(questIds, quest.id, 'quest id');
      for (const step of quest.steps) {
        this.assertUnique(stepIds, step.id, 'questStep id');
      }
      for (const assignedCharId of quest.characterIds ?? []) {
        if (!characterIds.has(assignedCharId)) {
          throw new BadRequestException(
            `Quest "${quest.id}" references unknown characterId "${assignedCharId}"`,
          );
        }
      }
    }

    const rollIds = new Set<string>();
    for (const roll of diceRolls) {
      this.assertUnique(rollIds, roll.id, 'diceRoll id');
      if (roll.characterId && !characterIds.has(roll.characterId)) {
        throw new BadRequestException(
          `DiceRoll "${roll.id}" references unknown characterId "${roll.characterId}"`,
        );
      }
    }

    const relationIds = new Set<string>();
    for (const relation of relations) {
      this.assertUnique(relationIds, relation.id, 'relation id');
      if (relation.isGlobal) {
        if (relation.characterId) {
          throw new BadRequestException(
            `Global relation "${relation.id}" cannot specify characterId`,
          );
        }
      } else {
        if (!relation.characterId) {
          throw new BadRequestException(
            `Personal relation "${relation.id}" must specify characterId`,
          );
        }
        if (!characterIds.has(relation.characterId)) {
          throw new BadRequestException(
            `Relation "${relation.id}" references unknown characterId "${relation.characterId}"`,
          );
        }
      }
    }
  }

  private assertUnique(seen: Set<string>, value: string, label: string): void {
    if (seen.has(value)) {
      throw new BadRequestException(`Duplicate ${label} "${value}" in snapshot`);
    }
    seen.add(value);
  }

  private parseDate(value: string | undefined): Date {
    if (!value) {
      return new Date();
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid ISO date "${value}" in snapshot`);
    }
    return parsed;
  }

  private parseRollResults(resultsJson: string, fallbackTotal: number): number[] {
    try {
      const raw: unknown = JSON.parse(resultsJson);
      if (Array.isArray(raw)) {
        return raw.filter(
          (entry): entry is number => typeof entry === 'number',
        );
      }
    } catch {
      // Fallback handled below
    }
    return [fallbackTotal];
  }

  private async cleanupAvatarFiles(urls: string[]): Promise<void> {
    await Promise.all(
      urls.map((url) =>
        this.avatarsService.deleteAvatarByUrl(url).catch(() => undefined),
      ),
    );
  }
}
