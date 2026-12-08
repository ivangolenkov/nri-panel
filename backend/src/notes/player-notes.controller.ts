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
import { type AuthUser, requirePlayerCharacterId } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import {
  CreatePlayerNoteDto,
  UpdatePlayerNoteDto,
} from './dto/player-note.dto';
import { NotesService } from './notes.service';

@Roles('PLAYER')
@Controller('me/player-notes')
export class PlayerNotesController {
  constructor(private readonly notesService: NotesService) {}

  @Post()
  createPlayerNote(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlayerNoteDto,
  ) {
    return this.notesService.createPlayerNote(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Patch(':noteId')
  updatePlayerNote(
    @CurrentUser() user: AuthUser,
    @Param('noteId') noteId: string,
    @Body() dto: UpdatePlayerNoteDto,
  ) {
    return this.notesService.updatePlayerNote(
      requirePlayerCharacterId(user),
      noteId,
      dto,
    );
  }

  @Delete(':noteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deletePlayerNote(
    @CurrentUser() user: AuthUser,
    @Param('noteId') noteId: string,
  ): Promise<void> {
    await this.notesService.deletePlayerNote(
      requirePlayerCharacterId(user),
      noteId,
    );
  }
}
