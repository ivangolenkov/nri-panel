import { RelationTargetKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  ValidateIf,
} from 'class-validator';
import {
  isDefined,
  isDefinedAndNotNull,
  trimString,
} from '../../character-items/dto/dto.helpers';

export class UpdateGmRelationDto {
  @ValidateIf(isDefined)
  @IsEnum(RelationTargetKind)
  kind?: RelationTargetKind;

  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ValidateIf(isDefined)
  @IsString()
  comment?: string;

  @ValidateIf(isDefined)
  @IsInt()
  value?: number;

  @ValidateIf(isDefined)
  @IsBoolean()
  isGlobal?: boolean;

  @ValidateIf(isDefinedAndNotNull)
  @IsString()
  @IsNotEmpty()
  characterId?: string | null;
}
