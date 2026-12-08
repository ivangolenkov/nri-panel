import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateCharacterNoteDto,
  UpdateCharacterNoteDto,
} from './dto/character-note.dto';
import {
  CreatePlayerNoteDto,
  UpdatePlayerNoteDto,
} from './dto/player-note.dto';
import { UpdateNoteVisibilityDto } from './dto/update-note-visibility.dto';

@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventsService: EventsService,
  ) {}

  async createCharacterNote(characterId: string, dto: CreateCharacterNoteDto) {
    await this.assertCharacterExists(characterId);
    const created = await this.executeOrNotFound(
      `Character "${characterId}" not found`,
      () =>
        this.prisma.characterNote.create({
          data: {
            characterId,
            title: dto.title,
            ...(dto.content !== undefined ? { content: dto.content } : {}),
            ...(dto.visibility !== undefined
              ? { visibility: dto.visibility }
              : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(created.characterId);
    return created;
  }

  async updateCharacterNote(noteId: string, dto: UpdateCharacterNoteDto) {
    const updated = await this.executeOrNotFound(
      `CharacterNote "${noteId}" not found`,
      () =>
        this.prisma.characterNote.update({
          where: { id: noteId },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.content !== undefined ? { content: dto.content } : {}),
            ...(dto.visibility !== undefined
              ? { visibility: dto.visibility }
              : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async updateCharacterNoteVisibility(
    noteId: string,
    dto: UpdateNoteVisibilityDto,
  ) {
    const updated = await this.executeOrNotFound(
      `CharacterNote "${noteId}" not found`,
      () =>
        this.prisma.characterNote.update({
          where: { id: noteId },
          data: { visibility: dto.visibility },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async deleteCharacterNote(noteId: string): Promise<void> {
    const deleted = await this.executeOrNotFound(
      `CharacterNote "${noteId}" not found`,
      () => this.prisma.characterNote.delete({ where: { id: noteId } }),
    );
    this.eventsService.emitCharacterUpdated(deleted.characterId);
  }

  async createPlayerNote(characterId: string, dto: CreatePlayerNoteDto) {
    await this.assertCharacterExists(characterId);
    const created = await this.executeOrNotFound(
      `Character "${characterId}" not found`,
      () =>
        this.prisma.playerNote.create({
          data: {
            characterId,
            title: dto.title,
            ...(dto.content !== undefined ? { content: dto.content } : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(created.characterId);
    return created;
  }

  async updatePlayerNote(
    characterId: string,
    noteId: string,
    dto: UpdatePlayerNoteDto,
  ) {
    const existing = await this.prisma.playerNote.findUnique({
      where: { id: noteId },
      select: { id: true, characterId: true },
    });

    if (!existing || existing.characterId !== characterId) {
      throw new NotFoundException(`PlayerNote "${noteId}" not found`);
    }

    const updated = await this.executeOrNotFound(
      `PlayerNote "${noteId}" not found`,
      () =>
        this.prisma.playerNote.update({
          where: { id: noteId },
          data: {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.content !== undefined ? { content: dto.content } : {}),
          },
        }),
    );
    this.eventsService.emitCharacterUpdated(updated.characterId);
    return updated;
  }

  async deletePlayerNote(characterId: string, noteId: string): Promise<void> {
    const deleted = await this.prisma.playerNote.deleteMany({
      where: { id: noteId, characterId },
    });

    if (deleted.count === 0) {
      throw new NotFoundException(`PlayerNote "${noteId}" not found`);
    }

    this.eventsService.emitCharacterUpdated(characterId);
  }

  private async assertCharacterExists(characterId: string): Promise<void> {
    const character = await this.prisma.character.findUnique({
      where: { id: characterId },
      select: { id: true },
    });

    if (!character) {
      throw new NotFoundException(`Character "${characterId}" not found`);
    }
  }

  private async executeOrNotFound<T>(
    notFoundMessage: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2025' || error.code === 'P2003')
      ) {
        throw new NotFoundException(notFoundMessage);
      }
      throw error;
    }
  }
}
