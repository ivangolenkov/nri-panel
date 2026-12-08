import { EffectKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { isDefined, isDefinedAndNotNull, trimString } from './dto.helpers';

export class CreateStatusEffectDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;

  @ValidateIf(isDefined)
  @IsEnum(EffectKind)
  kind?: EffectKind;

  @ValidateIf(isDefinedAndNotNull)
  @IsString()
  duration?: string | null;
}

export class UpdateStatusEffectDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;

  @ValidateIf(isDefined)
  @IsEnum(EffectKind)
  kind?: EffectKind;

  @ValidateIf(isDefinedAndNotNull)
  @IsString()
  duration?: string | null;
}
