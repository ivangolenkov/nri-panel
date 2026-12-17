import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateCallPresenceDto {
  @IsBoolean()
  inCall!: boolean;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  clientId!: string;

  @IsOptional()
  @IsBoolean()
  isRecording?: boolean;
}
