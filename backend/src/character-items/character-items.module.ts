import { Module } from '@nestjs/common';
import { CharacterItemsService } from './character-items.service';
import { GmCharacterItemsController } from './gm-character-items.controller';
import { MeCharacterItemsController } from './me-character-items.controller';

@Module({
  controllers: [GmCharacterItemsController, MeCharacterItemsController],
  providers: [CharacterItemsService],
})
export class CharacterItemsModule {}
