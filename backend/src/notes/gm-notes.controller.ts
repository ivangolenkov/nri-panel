import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import {
  CreateCharacterNoteDto,
  UpdateCharacterNoteDto,
} from './dto/character-note.dto';
import { UpdateNoteVisibilityDto } from './dto/update-note-visibility.dto';
import { NotesService } from './notes.service';

@Roles('GM')
@Controller('gm')
export class GmNotesController {
  constructor(private readonly notesService: NotesService) {}

  @Post('characters/:id/notes')
  createCharacterNote(
    @Param('id') characterId: string,
    @Body() dto: CreateCharacterNoteDto,
  ) {
    return this.notesService.createCharacterNote(characterId, dto);
  }

  @Patch('notes/:noteId')
  updateCharacterNote(
    @Param('noteId') noteId: string,
    @Body() dto: UpdateCharacterNoteDto,
  ) {
    return this.notesService.updateCharacterNote(noteId, dto);
  }

  @Patch('notes/:noteId/visibility')
  updateCharacterNoteVisibility(
    @Param('noteId') noteId: string,
    @Body() dto: UpdateNoteVisibilityDto,
  ) {
    return this.notesService.updateCharacterNoteVisibility(noteId, dto);
  }

  @Delete('notes/:noteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCharacterNote(@Param('noteId') noteId: string): Promise<void> {
    await this.notesService.deleteCharacterNote(noteId);
  }
}
