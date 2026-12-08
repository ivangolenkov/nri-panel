import { RollKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateRollDto {
  @IsEnum(RollKind)
  kind!: RollKind;

  @ValidateIf((obj: CreateRollDto) => obj.kind === RollKind.DICE)
  @IsInt()
  @Min(2)
  @Max(1000)
  sides?: number;

  @ValidateIf(
    (obj: CreateRollDto) =>
      obj.kind === RollKind.DICE && obj.count !== undefined,
  )
  @IsInt()
  @Min(1)
  @Max(100)
  count?: number;

  @ValidateIf(
    (obj: CreateRollDto) =>
      obj.kind === RollKind.DICE && obj.modifier !== undefined,
  )
  @IsInt()
  @Min(-10000)
  @Max(10000)
  modifier?: number;

  @ValidateIf((obj: CreateRollDto) => obj.kind === RollKind.RANGE)
  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  min?: number;

  @ValidateIf((obj: CreateRollDto) => obj.kind === RollKind.RANGE)
  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  max?: number;

  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  label?: string;
}
