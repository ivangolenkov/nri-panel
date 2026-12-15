import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Visibility } from '@prisma/client';
import { CallService } from '../call/call.service';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { AvatarsService } from '../uploads/avatars.service';
import { CreateCharacterDto } from './dto/create-character.dto';
import type { StatName } from './dto/spend-stat.dto';
import { UpdateCharacterDto } from './dto/update-character.dto';

const STAT_INCREMENT_DATA: Record<
  StatName,
  Prisma.CharacterUpdateManyMutationInput
> = {
  strength: { strength: { increment: 1 } },
  agility: { agility: { increment: 1 } },
  magic: { magic: { increment: 1 } },
};

const orderedCollectionsInclude = {
  skills: { orderBy: { id: 'asc' } },
  spells: { orderBy: { id: 'asc' } },
  statusEffects: { orderBy: { id: 'asc' } },
  inventory: { orderBy: { id: 'asc' } },
} satisfies Prisma.CharacterInclude;

const gmCharacterInclude = {
  ...orderedCollectionsInclude,
  notes: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  playerNotes: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
} satisfies Prisma.CharacterInclude;

@Injectable()
export class CharactersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avatarsService: AvatarsService,
    private readonly eventsService: EventsService,
    private readonly callService: CallService,
  ) {}

  async findAllForGm() {
    return this.prisma.character.findMany({
      orderBy: { createdAt: 'asc' },
      include: gmCharacterInclude,
    });
  }

  async create(dto: CreateCharacterDto) {
    const created = await this.prisma.character.create({
      data: {
        name: dto.name,
        ...(dto.level !== undefined ? { level: dto.level } : {}),
        ...(dto.strength !== undefined ? { strength: dto.strength } : {}),
        ...(dto.agility !== undefined ? { agility: dto.agility } : {}),
        ...(dto.magic !== undefined ? { magic: dto.magic } : {}),
        ...(dto.unspentStatPoints !== undefined
          ? { unspentStatPoints: dto.unspentStatPoints }
          : {}),
      },
      include: gmCharacterInclude,
    });

    this.eventsService.emitCharacterUpdated(created.id);
    return created;
  }

  async update(id: string, dto: UpdateCharacterDto) {
    try {
      const updated = await this.prisma.character.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.level !== undefined ? { level: dto.level } : {}),
          ...(dto.strength !== undefined ? { strength: dto.strength } : {}),
          ...(dto.agility !== undefined ? { agility: dto.agility } : {}),
          ...(dto.magic !== undefined ? { magic: dto.magic } : {}),
          ...(dto.unspentStatPoints !== undefined
            ? { unspentStatPoints: dto.unspentStatPoints }
            : {}),
        },
        include: gmCharacterInclude,
      });

      this.eventsService.emitCharacterUpdated(updated.id);
      return updated;
    } catch (error) {
      if (this.isRecordNotFoundError(error)) {
        throw new NotFoundException(`Character "${id}" not found`);
      }
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    const existing = await this.prisma.character.findUnique({
      where: { id },
      select: { id: true, avatarUrl: true },
    });

    if (!existing) {
      throw new NotFoundException(`Character "${id}" not found`);
    }

    try {
      await this.prisma.character.delete({
        where: { id },
      });
    } catch (error) {
      if (this.isRecordNotFoundError(error)) {
        throw new NotFoundException(`Character "${id}" not found`);
      }
      throw error;
    }

    await this.avatarsService.deleteAvatarByUrl(existing.avatarUrl);
    await this.callService.evictCharacter(id);
    this.eventsService.revokeCharacterAccess(id);
    this.eventsService.emitCharacterUpdated(id);
    this.eventsService.emitRelationsUpdated();
  }

  async regenerateToken(id: string) {
    const existing = await this.prisma.character.findUnique({
      where: { id },
      select: { id: true, accessToken: true },
    });

    if (!existing) {
      throw new NotFoundException(`Character "${id}" not found`);
    }

    let nextToken = randomBytes(24).toString('base64url');
    while (nextToken === existing.accessToken) {
      nextToken = randomBytes(24).toString('base64url');
    }

    const updated = await this.prisma.character.update({
      where: { id },
      data: { accessToken: nextToken },
      include: gmCharacterInclude,
    });

    await this.callService.evictCharacter(id);
    this.eventsService.revokeTokenAccess(existing.accessToken);
    this.eventsService.emitCharacterUpdated(id);
    return updated;
  }

  async uploadAvatar(id: string, file: Express.Multer.File | undefined) {
    const validFile = this.avatarsService.validateAvatarFile(file);

    const existing = await this.prisma.character.findUnique({
      where: { id },
      select: { id: true, avatarUrl: true },
    });

    if (!existing) {
      throw new NotFoundException(`Character "${id}" not found`);
    }

    const newAvatarUrl = await this.avatarsService.saveAvatar(
      id,
      validFile.buffer,
    );

    try {
      const updated = await this.prisma.character.update({
        where: { id },
        data: { avatarUrl: newAvatarUrl },
        include: gmCharacterInclude,
      });

      if (existing.avatarUrl && existing.avatarUrl !== newAvatarUrl) {
        await this.avatarsService.deleteAvatarByUrl(existing.avatarUrl);
      }

      this.eventsService.emitCharacterUpdated(id);
      return updated;
    } catch (error) {
      await this.avatarsService.deleteAvatarByUrl(newAvatarUrl);
      if (this.isRecordNotFoundError(error)) {
        throw new NotFoundException(`Character "${id}" not found`);
      }
      throw error;
    }
  }

  async levelUp(id: string) {
    try {
      const updated = await this.prisma.character.update({
        where: { id },
        data: {
          level: { increment: 1 },
          unspentStatPoints: { increment: 1 },
        },
        include: gmCharacterInclude,
      });

      this.eventsService.emitCharacterUpdated(updated.id);
      return updated;
    } catch (error) {
      if (this.isRecordNotFoundError(error)) {
        throw new NotFoundException(`Character "${id}" not found`);
      }
      throw error;
    }
  }

  async updateForPlayer(characterId: string, dto: UpdateCharacterDto) {
    await this.update(characterId, dto);
    return this.findMe(characterId);
  }

  async levelUpForPlayer(characterId: string) {
    await this.levelUp(characterId);
    return this.findMe(characterId);
  }

  async uploadAvatarForPlayer(
    characterId: string,
    file: Express.Multer.File | undefined,
  ) {
    await this.uploadAvatar(characterId, file);
    return this.findMe(characterId);
  }

  async spendStat(characterId: string, stat: StatName) {
    const result = await this.prisma.character.updateMany({
      where: {
        id: characterId,
        unspentStatPoints: { gt: 0 },
      },
      data: {
        unspentStatPoints: { decrement: 1 },
        ...STAT_INCREMENT_DATA[stat],
      },
    });

    if (result.count === 0) {
      throw new BadRequestException('No unspent stat points available');
    }

    this.eventsService.emitCharacterUpdated(characterId);
    return this.findMe(characterId);
  }

  async findMe(characterId: string) {
    const character = await this.prisma.character.findUnique({
      where: { id: characterId },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        level: true,
        strength: true,
        agility: true,
        magic: true,
        unspentStatPoints: true,
        createdAt: true,
        updatedAt: true,
        ...orderedCollectionsInclude,
        notes: {
          where: {
            visibility: {
              in: [Visibility.ALL, Visibility.OWNER_AND_GM],
            },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
        playerNotes: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!character) {
      throw new NotFoundException(`Character "${characterId}" not found`);
    }

    return character;
  }

  async getPartyForCharacter(characterId: string) {
    return this.prisma.character.findMany({
      where: {
        id: { not: characterId },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        level: true,
        statusEffects: {
          orderBy: { id: 'asc' },
        },
        notes: {
          where: {
            visibility: {
              in: [Visibility.ALL, Visibility.OTHERS_AND_GM],
            },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
        relations: {
          where: {
            isGlobal: false,
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
  }

  private isRecordNotFoundError(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2025'
    );
  }
}
