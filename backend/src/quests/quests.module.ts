import { Module } from '@nestjs/common';
import { GmQuestsController } from './gm-quests.controller';
import { PlayerQuestsController } from './player-quests.controller';
import { QuestsService } from './quests.service';

@Module({
  controllers: [GmQuestsController, PlayerQuestsController],
  providers: [QuestsService],
  exports: [QuestsService],
})
export class QuestsModule {}
