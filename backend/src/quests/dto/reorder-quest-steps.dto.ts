import { IsArray, IsString } from 'class-validator';

export class ReorderQuestStepsDto {
  @IsArray()
  @IsString({ each: true })
  stepIds!: string[];
}
