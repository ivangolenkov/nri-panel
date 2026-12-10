import { Module } from '@nestjs/common';
import { GmRelationsController } from './gm-relations.controller';
import { PlayerRelationsController } from './player-relations.controller';
import { RelationsService } from './relations.service';

@Module({
  controllers: [GmRelationsController, PlayerRelationsController],
  providers: [RelationsService],
})
export class RelationsModule {}
