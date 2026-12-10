import { RelationTargetKind } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  ValidateIf,
} from 'class-validator';
import { isDefined, trimString } from '../../character-items/dto/dto.helpers';

export class UpdatePlayerRelationDto {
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
}
