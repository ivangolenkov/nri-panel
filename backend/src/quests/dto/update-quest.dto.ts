import { QuestStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsString,
  ValidateIf,
} from 'class-validator';
import { isDefined, trimString } from '../../character-items/dto/dto.helpers';

export class UpdateQuestDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;

  @ValidateIf(isDefined)
  @IsEnum(QuestStatus)
  status?: QuestStatus;

  @ValidateIf(isDefined)
  @IsBoolean()
  isGlobal?: boolean;

  @ValidateIf(isDefined)
  @IsArray()
  @IsString({ each: true })
  characterIds?: string[];
}
