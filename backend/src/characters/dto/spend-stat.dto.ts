import { IsIn } from 'class-validator';

export const ALLOWED_STATS = ['strength', 'agility', 'magic'] as const;
export type StatName = (typeof ALLOWED_STATS)[number];

export class SpendStatDto {
  @IsIn(ALLOWED_STATS)
  stat!: StatName;
}
