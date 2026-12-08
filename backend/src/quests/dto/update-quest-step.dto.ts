import { QuestStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  ValidateIf,
} from 'class-validator';
import { isDefined, trimString } from '../../character-items/dto/dto.helpers';

export class UpdateQuestStepDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ValidateIf(isDefined)
  @IsEnum(QuestStatus)
  status?: QuestStatus;

  @ValidateIf(isDefined)
  @IsBoolean()
  isHidden?: boolean;

  @ValidateIf(isDefined)
  @IsInt()
  sortOrder?: number;
}
