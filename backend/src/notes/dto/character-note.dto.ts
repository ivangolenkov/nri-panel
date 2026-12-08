import { Visibility } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { isDefined, trimString } from '../../character-items/dto/dto.helpers';

export class CreateCharacterNoteDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ValidateIf(isDefined)
  @IsString()
  content?: string;

  @ValidateIf(isDefined)
  @IsEnum(Visibility)
  visibility?: Visibility;
}

export class UpdateCharacterNoteDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ValidateIf(isDefined)
  @IsString()
  content?: string;

  @ValidateIf(isDefined)
  @IsEnum(Visibility)
  visibility?: Visibility;
}
