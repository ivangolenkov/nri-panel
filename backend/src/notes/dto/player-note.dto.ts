import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { isDefined, trimString } from '../../character-items/dto/dto.helpers';

export class CreatePlayerNoteDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ValidateIf(isDefined)
  @IsString()
  content?: string;
}

export class UpdatePlayerNoteDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  title?: string;

  @ValidateIf(isDefined)
  @IsString()
  content?: string;
}
