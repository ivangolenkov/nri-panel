import { Module } from '@nestjs/common';
import { CharacterItemsService } from './character-items.service';
import { GmCharacterItemsController } from './gm-character-items.controller';

@Module({
  controllers: [GmCharacterItemsController],
  providers: [CharacterItemsService],
})
export class CharacterItemsModule {}
