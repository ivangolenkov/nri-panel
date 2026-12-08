import { Controller, Get } from '@nestjs/common';
import { type AuthUser, requirePlayerCharacterId } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { CharactersService } from './characters.service';

@Roles('PLAYER')
@Controller('party')
export class PartyController {
  constructor(private readonly charactersService: CharactersService) {}

  @Get()
  getParty(@CurrentUser() user: AuthUser) {
    return this.charactersService.getPartyForCharacter(
      requirePlayerCharacterId(user),
    );
  }
}
