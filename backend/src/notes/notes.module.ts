import { Module } from '@nestjs/common';
import { GmNotesController } from './gm-notes.controller';
import { NotesService } from './notes.service';
import { PlayerNotesController } from './player-notes.controller';

@Module({
  controllers: [GmNotesController, PlayerNotesController],
  providers: [NotesService],
  exports: [NotesService],
})
export class NotesModule {}
