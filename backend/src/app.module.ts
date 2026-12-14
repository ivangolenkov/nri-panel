import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import { RolesGuard } from './auth/roles.guard';
import { TokenGuard } from './auth/token.guard';
import { CallModule } from './call/call.module';
import { CharactersModule } from './characters/characters.module';
import { CharacterItemsModule } from './character-items/character-items.module';
import { EventsModule } from './events/events.module';
import { HealthModule } from './health/health.module';
import { NotesModule } from './notes/notes.module';
import { PrismaModule } from './prisma/prisma.module';
import { QuestsModule } from './quests/quests.module';
import { RelationsModule } from './relations/relations.module';
import { RollsModule } from './rolls/rolls.module';
import { SessionModule } from './session/session.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    EventsModule,
    HealthModule,
    CallModule,
    CharactersModule,
    CharacterItemsModule,
    NotesModule,
    QuestsModule,
    RelationsModule,
    RollsModule,
    SessionModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: TokenGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
