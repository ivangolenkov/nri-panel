import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, ValidateIf } from 'class-validator';
import { isDefined, trimString } from './dto.helpers';

export class CreateInventoryItemDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ValidateIf(isDefined)
  @IsInt()
  quantity?: number;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;
}

export class UpdateInventoryItemDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ValidateIf(isDefined)
  @IsInt()
  quantity?: number;

  @ValidateIf(isDefined)
  @IsString()
  description?: string;
}
