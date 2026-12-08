import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { type AuthUser, requirePlayerCharacterId } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { CharactersService } from './characters.service';
import { SpendStatDto } from './dto/spend-stat.dto';

@Roles('PLAYER')
@Controller('me')
export class MeController {
  constructor(private readonly charactersService: CharactersService) {}

  @Get()
  getMe(@CurrentUser() user: AuthUser) {
    return this.charactersService.findMe(requirePlayerCharacterId(user));
  }

  @Post('spend-stat')
  @HttpCode(HttpStatus.OK)
  spendStat(@CurrentUser() user: AuthUser, @Body() dto: SpendStatDto) {
    return this.charactersService.spendStat(
      requirePlayerCharacterId(user),
      dto.stat,
    );
  }
}
