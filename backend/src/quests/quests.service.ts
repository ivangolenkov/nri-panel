import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateQuestDto } from './dto/create-quest.dto';
import { CreateQuestStepDto } from './dto/create-quest-step.dto';
import { ReorderQuestStepsDto } from './dto/reorder-quest-steps.dto';
import { UpdateQuestDto } from './dto/update-quest.dto';
import { UpdateQuestStepDto } from './dto/update-quest-step.dto';

const gmQuestInclude = {
  steps: {
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  },
  assignments: {
    select: { characterId: true },
  },
} satisfies Prisma.QuestInclude;

type GmQuestRecord = Prisma.QuestGetPayload<{ include: typeof gmQuestInclude }>;

@Injectable()
export class QuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async findAllForGm() {
    const quests = await this.prisma.quest.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: gmQuestInclude,
    });

    return quests.map((quest) => this.formatGmQuest(quest));
  }

  async findAllForPlayer(characterId: string) {
    return this.prisma.quest.findMany({
      where: {
        OR: [
          { isGlobal: true },
          { assignments: { some: { characterId } } },
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        isGlobal: true,
        createdAt: true,
        updatedAt: true,
        steps: {
          where: { isHidden: false },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            questId: true,
            sortOrder: true,
            title: true,
            status: true,
          },
        },
      },
    });
  }

  async createQuest(dto: CreateQuestDto) {
    const uniqueCharacterIds =
      dto.characterIds !== undefined ? [...new Set(dto.characterIds)] : [];

    const created = await this.prisma.$transaction(async (tx) => {
      if (uniqueCharacterIds.length > 0) {
        await this.assertCharactersExist(uniqueCharacterIds, tx);
      }

      return tx.quest.create({
        data: {
          title: dto.title,
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.isGlobal !== undefined ? { isGlobal: dto.isGlobal } : {}),
          ...(uniqueCharacterIds.length > 0
            ? {
                assignments: {
                  create: uniqueCharacterIds.map((characterId) => ({
                    characterId,
                  })),
                },
              }
            : {}),
        },
        include: gmQuestInclude,
      });
    });

    this.eventsService.emitQuestsUpdated();
    return this.formatGmQuest(created);
  }

  async updateQuest(questId: string, dto: UpdateQuestDto) {
    const uniqueCharacterIds =
      dto.characterIds !== undefined
        ? [...new Set(dto.characterIds)]
        : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.assertQuestExists(questId, tx);

      if (uniqueCharacterIds !== undefined) {
        await this.assertCharactersExist(uniqueCharacterIds, tx);
        await tx.questAssignment.deleteMany({ where: { questId } });
        if (uniqueCharacterIds.length > 0) {
          await tx.questAssignment.createMany({
            data: uniqueCharacterIds.map((characterId) => ({
              questId,
              characterId,
            })),
          });
        }
      }

      return tx.quest.update({
        where: { id: questId },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.isGlobal !== undefined ? { isGlobal: dto.isGlobal } : {}),
        },
        include: gmQuestInclude,
      });
    });

    this.eventsService.emitQuestsUpdated();
    return this.formatGmQuest(updated);
  }

  async deleteQuest(questId: string): Promise<void> {
    await this.executeOrNotFound(`Quest "${questId}" not found`, () =>
      this.prisma.quest.delete({ where: { id: questId } }),
    );
    this.eventsService.emitQuestsUpdated();
  }

  async createStep(questId: string, dto: CreateQuestStepDto) {
    const created = await this.prisma.$transaction(async (tx) => {
      await this.assertQuestExists(questId, tx);

      let sortOrder = dto.sortOrder;
      if (sortOrder === undefined) {
        const aggregate = await tx.questStep.aggregate({
          where: { questId },
          _max: { sortOrder: true },
        });
        sortOrder =
          aggregate._max.sortOrder !== null ? aggregate._max.sortOrder + 1 : 0;
      }

      return tx.questStep.create({
        data: {
          questId,
          title: dto.title,
          sortOrder,
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.isHidden !== undefined ? { isHidden: dto.isHidden } : {}),
        },
      });
    });

    this.eventsService.emitQuestsUpdated();
    return created;
  }

  async updateStep(stepId: string, dto: UpdateQuestStepDto) {
    const updated = await this.executeOrNotFound(
      `QuestStep "${stepId}" not found`,
      () =>
        this.prisma.questStep.update({
          where: { id: stepId },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
            ...(dto.isHidden !== undefined ? { isHidden: dto.isHidden } : {}),
            ...(dto.sortOrder !== undefined
              ? { sortOrder: dto.sortOrder }
              : {}),
          },
        }),
    );

    this.eventsService.emitQuestsUpdated();
    return updated;
  }

  async deleteStep(stepId: string): Promise<void> {
    await this.executeOrNotFound(`QuestStep "${stepId}" not found`, () =>
      this.prisma.questStep.delete({ where: { id: stepId } }),
    );
    this.eventsService.emitQuestsUpdated();
  }

  async reorderSteps(questId: string, dto: ReorderQuestStepsDto) {
    const steps = await this.prisma.$transaction(async (tx) => {
      await this.assertQuestExists(questId, tx);

      const existingSteps = await tx.questStep.findMany({
        where: { questId },
        select: { id: true },
      });

      const uniqueStepIds = new Set(dto.stepIds);
      if (uniqueStepIds.size !== dto.stepIds.length) {
        throw new BadRequestException('stepIds must not contain duplicates');
      }

      const existingIds = new Set(existingSteps.map((step) => step.id));
      if (
        dto.stepIds.length !== existingIds.size ||
        dto.stepIds.some((stepId) => !existingIds.has(stepId))
      ) {
        throw new BadRequestException(
          'stepIds must exactly match all step IDs of the quest',
        );
      }

      for (let index = 0; index < dto.stepIds.length; index += 1) {
        await tx.questStep.update({
          where: { id: dto.stepIds[index] },
          data: { sortOrder: index },
        });
      }

      return tx.questStep.findMany({
        where: { questId },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
    });

    this.eventsService.emitQuestsUpdated();
    return steps;
  }

  private formatGmQuest(quest: GmQuestRecord) {
    const { assignments, ...rest } = quest;
    return {
      ...rest,
      characterIds: assignments.map((assignment) => assignment.characterId),
    };
  }

  private async assertQuestExists(
    questId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    const quest = await client.quest.findUnique({
      where: { id: questId },
      select: { id: true },
    });

    if (!quest) {
      throw new NotFoundException(`Quest "${questId}" not found`);
    }
  }

  private async assertCharactersExist(
    characterIds: string[],
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    if (characterIds.length === 0) {
      return;
    }

    const foundCharacters = await client.character.findMany({
      where: { id: { in: characterIds } },
      select: { id: true },
    });

    if (foundCharacters.length !== characterIds.length) {
      const foundSet = new Set(foundCharacters.map((character) => character.id));
      const missingIds = characterIds.filter((id) => !foundSet.has(id));
      throw new BadRequestException(
        `Unknown characterIds: ${missingIds.join(', ')}`,
      );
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
