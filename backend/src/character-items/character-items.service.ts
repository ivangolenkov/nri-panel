import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateInventoryItemDto,
  UpdateInventoryItemDto,
} from './dto/inventory-item.dto';
import { CreateSkillDto, UpdateSkillDto } from './dto/skill.dto';
import { CreateSpellDto, UpdateSpellDto } from './dto/spell.dto';
import {
  CreateStatusEffectDto,
  UpdateStatusEffectDto,
} from './dto/status-effect.dto';

@Injectable()
export class CharacterItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async createSkill(characterId: string, dto: CreateSkillDto) {
    await this.assertCharacterExists(characterId);
    const created = await this.executeOrNotFound(
      `Character "${characterId}" not found`,
      () =>
        this.prisma.skill.create({
          data: {
            characterId,
            name: dto.name,
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
            ...(dto.level !== undefined ? { level: dto.level } : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(created.characterId);
    return created;
  }

  async updateSkill(
    skillId: string,
    dto: UpdateSkillDto,
    ownerCharacterId?: string,
  ) {
    if (ownerCharacterId !== undefined) {
      const existing = await this.prisma.skill.findUnique({
        where: { id: skillId },
        select: { id: true, characterId: true },
      });
      if (!existing || existing.characterId !== ownerCharacterId) {
        throw new NotFoundException(`Skill "${skillId}" not found`);
      }
    }

    const updated = await this.executeOrNotFound(
      `Skill "${skillId}" not found`,
      () =>
        this.prisma.skill.update({
          where: { id: skillId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
            ...(dto.level !== undefined ? { level: dto.level } : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async deleteSkill(skillId: string, ownerCharacterId?: string): Promise<void> {
    if (ownerCharacterId !== undefined) {
      const deleted = await this.prisma.skill.deleteMany({
        where: { id: skillId, characterId: ownerCharacterId },
      });
      if (deleted.count === 0) {
        throw new NotFoundException(`Skill "${skillId}" not found`);
      }
      this.eventsService.emitCharacterUpdated(ownerCharacterId);
      return;
    }

    const deleted = await this.executeOrNotFound(
      `Skill "${skillId}" not found`,
      () => this.prisma.skill.delete({ where: { id: skillId } }),
    );
    this.eventsService.emitCharacterUpdated(deleted.characterId);
  }

  async createSpell(characterId: string, dto: CreateSpellDto) {
    await this.assertCharacterExists(characterId);
    const created = await this.executeOrNotFound(
      `Character "${characterId}" not found`,
      () =>
        this.prisma.spell.create({
          data: {
            characterId,
            name: dto.name,
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(created.characterId);
    return created;
  }

  async updateSpell(
    spellId: string,
    dto: UpdateSpellDto,
    ownerCharacterId?: string,
  ) {
    if (ownerCharacterId !== undefined) {
      const existing = await this.prisma.spell.findUnique({
        where: { id: spellId },
        select: { id: true, characterId: true },
      });
      if (!existing || existing.characterId !== ownerCharacterId) {
        throw new NotFoundException(`Spell "${spellId}" not found`);
      }
    }

    const updated = await this.executeOrNotFound(
      `Spell "${spellId}" not found`,
      () =>
        this.prisma.spell.update({
          where: { id: spellId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async deleteSpell(spellId: string, ownerCharacterId?: string): Promise<void> {
    if (ownerCharacterId !== undefined) {
      const deleted = await this.prisma.spell.deleteMany({
        where: { id: spellId, characterId: ownerCharacterId },
      });
      if (deleted.count === 0) {
        throw new NotFoundException(`Spell "${spellId}" not found`);
      }
      this.eventsService.emitCharacterUpdated(ownerCharacterId);
      return;
    }

    const deleted = await this.executeOrNotFound(
      `Spell "${spellId}" not found`,
      () => this.prisma.spell.delete({ where: { id: spellId } }),
    );
    this.eventsService.emitCharacterUpdated(deleted.characterId);
  }

  async createStatusEffect(characterId: string, dto: CreateStatusEffectDto) {
    await this.assertCharacterExists(characterId);
    const created = await this.executeOrNotFound(
      `Character "${characterId}" not found`,
      () =>
        this.prisma.statusEffect.create({
          data: {
            characterId,
            name: dto.name,
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
            ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
            ...(dto.duration !== undefined ? { duration: dto.duration } : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(created.characterId);
    return created;
  }

  async updateStatusEffect(
    effectId: string,
    dto: UpdateStatusEffectDto,
    ownerCharacterId?: string,
  ) {
    if (ownerCharacterId !== undefined) {
      const existing = await this.prisma.statusEffect.findUnique({
        where: { id: effectId },
        select: { id: true, characterId: true },
      });
      if (!existing || existing.characterId !== ownerCharacterId) {
        throw new NotFoundException(`StatusEffect "${effectId}" not found`);
      }
    }

    const updated = await this.executeOrNotFound(
      `StatusEffect "${effectId}" not found`,
      () =>
        this.prisma.statusEffect.update({
          where: { id: effectId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
            ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
            ...(dto.duration !== undefined ? { duration: dto.duration } : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async deleteStatusEffect(
    effectId: string,
    ownerCharacterId?: string,
  ): Promise<void> {
    if (ownerCharacterId !== undefined) {
      const deleted = await this.prisma.statusEffect.deleteMany({
        where: { id: effectId, characterId: ownerCharacterId },
      });
      if (deleted.count === 0) {
        throw new NotFoundException(`StatusEffect "${effectId}" not found`);
      }
      this.eventsService.emitCharacterUpdated(ownerCharacterId);
      return;
    }

    const deleted = await this.executeOrNotFound(
      `StatusEffect "${effectId}" not found`,
      () => this.prisma.statusEffect.delete({ where: { id: effectId } }),
    );
    this.eventsService.emitCharacterUpdated(deleted.characterId);
  }

  async createInventoryItem(characterId: string, dto: CreateInventoryItemDto) {
    await this.assertCharacterExists(characterId);
    const created = await this.executeOrNotFound(
      `Character "${characterId}" not found`,
      () =>
        this.prisma.inventoryItem.create({
          data: {
            characterId,
            name: dto.name,
            ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(created.characterId);
    return created;
  }

  async updateInventoryItem(
    itemId: string,
    dto: UpdateInventoryItemDto,
    ownerCharacterId?: string,
  ) {
    if (ownerCharacterId !== undefined) {
      const existing = await this.prisma.inventoryItem.findUnique({
        where: { id: itemId },
        select: { id: true, characterId: true },
      });
      if (!existing || existing.characterId !== ownerCharacterId) {
        throw new NotFoundException(`InventoryItem "${itemId}" not found`);
      }
    }

    const updated = await this.executeOrNotFound(
      `InventoryItem "${itemId}" not found`,
      () =>
        this.prisma.inventoryItem.update({
          where: { id: itemId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description }
              : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async deleteInventoryItem(
    itemId: string,
    ownerCharacterId?: string,
  ): Promise<void> {
    if (ownerCharacterId !== undefined) {
      const deleted = await this.prisma.inventoryItem.deleteMany({
        where: { id: itemId, characterId: ownerCharacterId },
      });
      if (deleted.count === 0) {
        throw new NotFoundException(`InventoryItem "${itemId}" not found`);
      }
      this.eventsService.emitCharacterUpdated(ownerCharacterId);
      return;
    }

    const deleted = await this.executeOrNotFound(
      `InventoryItem "${itemId}" not found`,
      () => this.prisma.inventoryItem.delete({ where: { id: itemId } }),
    );
    this.eventsService.emitCharacterUpdated(deleted.characterId);
  }

  private async assertCharacterExists(characterId: string): Promise<void> {
    const character = await this.prisma.character.findUnique({
      where: { id: characterId },
      select: { id: true },
    });

    if (!character) {
      throw new NotFoundException(`Character "${characterId}" not found`);
    }
  }

  private async executeOrNotFound<T>(
    notFoundMessage: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2025' || error.code === 'P2003')
      ) {
        throw new NotFoundException(notFoundMessage);
      }
      throw error;
    }
  }
}
