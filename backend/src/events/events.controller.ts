import { Controller, MessageEvent, Req, Sse, SseSignal } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AllowQueryToken } from '../auth/allow-query-token.decorator';
import type { AuthenticatedRequest, AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { EventsService } from './events.service';

@AllowQueryToken()
@Roles('GM', 'PLAYER')
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Sse()
  stream(
    @CurrentUser() user: AuthUser,
    @Req() request: AuthenticatedRequest,
    @SseSignal() signal: AbortSignal,
  ): Observable<MessageEvent> {
    return this.eventsService.subscribe({
      role: user.role,
      characterId: user.role === 'PLAYER' ? user.characterId : undefined,
      token: request.accessToken ?? '',
      request,
      signal,
    });
  }
}
