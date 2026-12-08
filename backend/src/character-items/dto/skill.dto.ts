import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { isDefined, trimString } from './dto.helpers';

export class CreateSkillDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;

  @ValidateIf(isDefined)
  @IsInt()
  level?: number;
}

export class UpdateSkillDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;

  @ValidateIf(isDefined)
  @IsInt()
  level?: number;
}
