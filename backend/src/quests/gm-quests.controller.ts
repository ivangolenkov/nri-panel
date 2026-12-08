import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { CreateQuestDto } from './dto/create-quest.dto';
import { CreateQuestStepDto } from './dto/create-quest-step.dto';
import { ReorderQuestStepsDto } from './dto/reorder-quest-steps.dto';
import { UpdateQuestDto } from './dto/update-quest.dto';
import { UpdateQuestStepDto } from './dto/update-quest-step.dto';
import { QuestsService } from './quests.service';

@Roles('GM')
@Controller('gm')
export class GmQuestsController {
  constructor(private readonly questsService: QuestsService) {}

  @Get('quests')
  findAllQuests() {
    return this.questsService.findAllForGm();
  }

  @Post('quests')
  createQuest(@Body() dto: CreateQuestDto) {
    return this.questsService.createQuest(dto);
  }

  @Patch('quests/:id')
  updateQuest(@Param('id') id: string, @Body() dto: UpdateQuestDto) {
    return this.questsService.updateQuest(id, dto);
  }

  @Delete('quests/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteQuest(@Param('id') id: string): Promise<void> {
    await this.questsService.deleteQuest(id);
  }

  @Post('quests/:id/steps')
  createStep(
    @Param('id') questId: string,
    @Body() dto: CreateQuestStepDto,
  ) {
    return this.questsService.createStep(questId, dto);
  }

  @Patch('quests/:id/steps/reorder')
  reorderSteps(
    @Param('id') questId: string,
    @Body() dto: ReorderQuestStepsDto,
  ) {
    return this.questsService.reorderSteps(questId, dto);
  }

  @Patch('steps/:stepId')
  updateStep(
    @Param('stepId') stepId: string,
    @Body() dto: UpdateQuestStepDto,
  ) {
    return this.questsService.updateStep(stepId, dto);
  }

  @Delete('steps/:stepId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteStep(@Param('stepId') stepId: string): Promise<void> {
    await this.questsService.deleteStep(stepId);
  }
}
