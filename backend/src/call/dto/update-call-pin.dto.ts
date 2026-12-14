import { IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class UpdateCallPinDto {
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  identity!: string | null;
}
