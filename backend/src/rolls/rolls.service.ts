import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DiceRoll, RollKind } from '@prisma/client';
import {
  type AuthUser,
  requirePlayerCharacterId,
  type UserRole,
} from '../auth/auth.types';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRollDto } from './dto/create-roll.dto';

export const ROLL_HISTORY_LIMIT = 100;

export interface DiceRollResponse {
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
  createdAt: Date;
}

@Injectable()
export class RollsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async findVisibleForUser(user: AuthUser): Promise<DiceRollResponse[]> {
    const rows =
      user.role === 'GM'
        ? await this.prisma.diceRoll.findMany({
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: ROLL_HISTORY_LIMIT,
          })
        : await this.prisma.diceRoll.findMany({
            where: {
              OR: [
                { isPrivate: false },
                {
                  isPrivate: true,
                  characterId: requirePlayerCharacterId(user),
                },
              ],
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: ROLL_HISTORY_LIMIT,
          });

    return rows.map((row) => this.toResponse(row));
  }

  async createRoll(
    user: AuthUser,
    dto: CreateRollDto,
  ): Promise<DiceRollResponse> {
    let characterId: string | null = null;
    let rollerName = 'Гейммастер';

    if (user.role === 'PLAYER') {
      const id = requirePlayerCharacterId(user);
      const character = await this.prisma.character.findUnique({
        where: { id },
        select: { id: true, name: true },
      });
      if (!character) {
        throw new NotFoundException(`Character "${id}" not found`);
      }
      characterId = character.id;
      rollerName = character.name;
    }

    const { formula, results, modifier, total } = this.computeRoll(dto);
    const isPrivate = dto.isPrivate ?? false;
    const label = dto.label ?? '';

    const created = await this.prisma.diceRoll.create({
      data: {
        rollerRole: user.role,
        characterId,
        rollerName,
        kind: dto.kind,
        formula,
        resultsJson: JSON.stringify(results),
        modifier,
        total,
        isPrivate,
        label,
      },
    });

    this.eventsService.emitRollsUpdated({
      isPrivate,
      rollerRole: user.role,
      characterId,
    });

    return this.toResponse(created);
  }

  async clearHistory(): Promise<void> {
    await this.prisma.diceRoll.deleteMany();
    this.eventsService.emitRollsUpdated({ isPrivate: false });
  }

  private computeRoll(dto: CreateRollDto): {
    formula: string;
    results: number[];
    modifier: number;
    total: number;
  } {
    if (dto.kind === RollKind.DICE) {
      const sides = dto.sides;
      if (sides === undefined) {
        throw new BadRequestException('sides is required for DICE roll');
      }
      const count = dto.count ?? 1;
      const modifier = dto.modifier ?? 0;

      const results: number[] = [];
      let sum = 0;
      for (let i = 0; i < count; i += 1) {
        const value = randomInt(1, sides + 1);
        results.push(value);
        sum += value;
      }

      const base = count === 1 ? `d${sides}` : `${count}d${sides}`;
      const modSuffix =
        modifier > 0
          ? ` + ${modifier}`
          : modifier < 0
            ? ` - ${Math.abs(modifier)}`
            : '';

      return {
        formula: `${base}${modSuffix}`,
        results,
        modifier,
        total: sum + modifier,
      };
    }

    const min = dto.min;
    const max = dto.max;
    if (min === undefined || max === undefined) {
      throw new BadRequestException('min and max are required for RANGE roll');
    }
    if (min > max) {
      throw new BadRequestException('min must be less than or equal to max');
    }

    const value = randomInt(min, max + 1);
    return {
      formula: `${min}..${max}`,
      results: [value],
      modifier: 0,
      total: value,
    };
  }

  private toResponse(row: DiceRoll): DiceRollResponse {
    let parsedResults: number[] = [];
    try {
      const raw: unknown = JSON.parse(row.resultsJson);
      if (Array.isArray(raw)) {
        parsedResults = raw.filter(
          (entry): entry is number => typeof entry === 'number',
        );
      }
    } catch {
      parsedResults = [row.total];
    }

    return {
      id: row.id,
      rollerRole: row.rollerRole === 'GM' ? 'GM' : 'PLAYER',
      characterId: row.characterId,
      rollerName: row.rollerName,
      kind: row.kind,
      formula: row.formula,
      results: parsedResults,
      modifier: row.modifier,
      total: row.total,
      isPrivate: row.isPrivate,
      label: row.label,
      createdAt: row.createdAt,
    };
  }
}
