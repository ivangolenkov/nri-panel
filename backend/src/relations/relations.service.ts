import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGmRelationDto } from './dto/create-gm-relation.dto';
import { CreatePlayerRelationDto } from './dto/create-player-relation.dto';
import { UpdateGmRelationDto } from './dto/update-gm-relation.dto';
import { UpdatePlayerRelationDto } from './dto/update-player-relation.dto';

@Injectable()
export class RelationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async findAllForGm() {
    return this.prisma.relation.findMany({
      orderBy: [{ isGlobal: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async findAllForPlayer(characterId: string) {
    return this.prisma.relation.findMany({
      where: {
        OR: [{ isGlobal: true }, { isGlobal: false, characterId }],
      },
      orderBy: [{ isGlobal: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async createForGm(dto: CreateGmRelationDto) {
    const isGlobal = dto.isGlobal ?? false;
    let characterId: string | null = null;

    if (isGlobal) {
      if (dto.characterId !== undefined && dto.characterId !== null) {
        throw new BadRequestException(
          'Global party relation cannot specify characterId',
        );
      }
      characterId = null;
    } else {
      if (!dto.characterId || dto.characterId.trim().length === 0) {
        throw new BadRequestException(
          'Personal relation must specify characterId',
        );
      }
      await this.assertCharacterExists(dto.characterId);
      characterId = dto.characterId;
    }

    const created = await this.prisma.relation.create({
      data: {
        name: dto.name,
        ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
        ...(dto.comment !== undefined ? { comment: dto.comment } : {}),
        ...(dto.value !== undefined ? { value: dto.value } : {}),
        isGlobal,
        characterId,
      },
    });

    this.eventsService.emitRelationsUpdated();
    return created;
  }

  async updateForGm(relationId: string, dto: UpdateGmRelationDto) {
    const existing = await this.prisma.relation.findUnique({
      where: { id: relationId },
    });

    if (!existing) {
      throw new NotFoundException(`Relation "${relationId}" not found`);
    }

    const nextIsGlobal =
      dto.isGlobal !== undefined ? dto.isGlobal : existing.isGlobal;
    let nextCharacterId: string | null;

    if (nextIsGlobal) {
      if (dto.characterId !== undefined && dto.characterId !== null) {
        throw new BadRequestException(
          'Global party relation cannot specify characterId',
        );
      }
      nextCharacterId = null;
    } else {
      const candidateCharacterId =
        dto.characterId !== undefined ? dto.characterId : existing.characterId;

      if (!candidateCharacterId || candidateCharacterId.trim().length === 0) {
        throw new BadRequestException(
          'Personal relation must specify characterId',
        );
      }

      if (candidateCharacterId !== existing.characterId) {
        await this.assertCharacterExists(candidateCharacterId);
      }
      nextCharacterId = candidateCharacterId;
    }

    const updated = await this.executeOrNotFound(
      `Relation "${relationId}" not found`,
      () =>
        this.prisma.relation.update({
          where: { id: relationId },
          data: {
            ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.comment !== undefined ? { comment: dto.comment } : {}),
            ...(dto.value !== undefined ? { value: dto.value } : {}),
            isGlobal: nextIsGlobal,
            characterId: nextCharacterId,
          },
        }),
    );

    this.eventsService.emitRelationsUpdated();
    return updated;
  }

  async deleteForGm(relationId: string): Promise<void> {
    await this.executeOrNotFound(`Relation "${relationId}" not found`, () =>
      this.prisma.relation.delete({ where: { id: relationId } }),
    );
    this.eventsService.emitRelationsUpdated();
  }

  async createForPlayer(characterId: string, dto: CreatePlayerRelationDto) {
    const created = await this.prisma.relation.create({
      data: {
        name: dto.name,
        ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
        ...(dto.comment !== undefined ? { comment: dto.comment } : {}),
        ...(dto.value !== undefined ? { value: dto.value } : {}),
        isGlobal: false,
        characterId,
      },
    });

    this.eventsService.emitRelationsUpdated();
    return created;
  }

  async updateForPlayer(
    characterId: string,
    relationId: string,
    dto: UpdatePlayerRelationDto,
  ) {
    const existing = await this.prisma.relation.findUnique({
      where: { id: relationId },
    });

    if (!existing) {
      throw new NotFoundException(`Relation "${relationId}" not found`);
    }

    if (existing.isGlobal) {
      throw new ForbiddenException(
        'Global party relations can only be modified by GM',
      );
    }

    if (existing.characterId !== characterId) {
      throw new NotFoundException(`Relation "${relationId}" not found`);
    }

    const updated = await this.executeOrNotFound(
      `Relation "${relationId}" not found`,
      () =>
        this.prisma.relation.update({
          where: { id: relationId },
          data: {
            ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.comment !== undefined ? { comment: dto.comment } : {}),
            ...(dto.value !== undefined ? { value: dto.value } : {}),
          },
        }),
    );

    this.eventsService.emitRelationsUpdated();
    return updated;
  }

  async deleteForPlayer(
    characterId: string,
    relationId: string,
  ): Promise<void> {
    const existing = await this.prisma.relation.findUnique({
      where: { id: relationId },
      select: { id: true, isGlobal: true, characterId: true },
    });

    if (!existing) {
      throw new NotFoundException(`Relation "${relationId}" not found`);
    }

    if (existing.isGlobal) {
      throw new ForbiddenException(
        'Global party relations can only be deleted by GM',
      );
    }

    if (existing.characterId !== characterId) {
      throw new NotFoundException(`Relation "${relationId}" not found`);
    }

    await this.executeOrNotFound(`Relation "${relationId}" not found`, () =>
      this.prisma.relation.delete({ where: { id: relationId } }),
    );
    this.eventsService.emitRelationsUpdated();
  }

  private async assertCharacterExists(characterId: string): Promise<void> {
    const found = await this.prisma.character.findUnique({
      where: { id: characterId },
      select: { id: true },
    });

    if (!found) {
      throw new BadRequestException(`Unknown characterId: ${characterId}`);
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
