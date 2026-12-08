import { Visibility } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateNoteVisibilityDto {
  @IsEnum(Visibility)
  visibility!: Visibility;
}
