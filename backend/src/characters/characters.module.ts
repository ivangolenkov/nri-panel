import { Module } from '@nestjs/common';
import { CallModule } from '../call/call.module';
import { AvatarsService } from '../uploads/avatars.service';
import { CharactersService } from './characters.service';
import { GmCharactersController } from './gm-characters.controller';
import { MeController } from './me.controller';
import { PartyController } from './party.controller';

@Module({
  imports: [CallModule],
  controllers: [GmCharactersController, MeController, PartyController],
  providers: [CharactersService, AvatarsService],
  exports: [CharactersService],
})
export class CharactersModule {}
