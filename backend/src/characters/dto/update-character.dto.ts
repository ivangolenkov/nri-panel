import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, ValidateIf } from 'class-validator';

const isDefined = (_obj: unknown, value: unknown): boolean =>
  value !== undefined;

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateCharacterDto {
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ValidateIf(isDefined)
  @IsInt()
  level?: number;

  @ValidateIf(isDefined)
  @IsInt()
  strength?: number;

  @ValidateIf(isDefined)
  @IsInt()
  agility?: number;

  @ValidateIf(isDefined)
  @IsInt()
  magic?: number;

  @ValidateIf(isDefined)
  @IsInt()
  unspentStatPoints?: number;
}
