import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { CreateRollDto } from './dto/create-roll.dto';
import { RollsService } from './rolls.service';

@Controller('rolls')
export class RollsController {
  constructor(private readonly rollsService: RollsService) {}

  @Get()
  findVisible(@CurrentUser() user: AuthUser) {
    return this.rollsService.findVisibleForUser(user);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRollDto) {
    return this.rollsService.createRoll(user, dto);
  }

  @Delete()
  @Roles('GM')
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearHistory(): Promise<void> {
    await this.rollsService.clearHistory();
  }
}
