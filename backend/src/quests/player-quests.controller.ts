import { Controller, Get } from '@nestjs/common';
import { type AuthUser, requirePlayerCharacterId } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { QuestsService } from './quests.service';

@Roles('PLAYER')
@Controller('quests')
export class PlayerQuestsController {
  constructor(private readonly questsService: QuestsService) {}

  @Get()
  findMyQuests(@CurrentUser() user: AuthUser) {
    return this.questsService.findAllForPlayer(requirePlayerCharacterId(user));
  }
}
