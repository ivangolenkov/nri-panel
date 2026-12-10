import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { type AuthUser, requirePlayerCharacterId } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { CreatePlayerRelationDto } from './dto/create-player-relation.dto';
import { UpdatePlayerRelationDto } from './dto/update-player-relation.dto';
import { RelationsService } from './relations.service';

@Roles('PLAYER')
@Controller()
export class PlayerRelationsController {
  constructor(private readonly relationsService: RelationsService) {}

  @Get('relations')
  findAll(@CurrentUser() user: AuthUser) {
    return this.relationsService.findAllForPlayer(
      requirePlayerCharacterId(user),
    );
  }

  @Post('me/relations')
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePlayerRelationDto,
  ) {
    return this.relationsService.createForPlayer(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Patch('me/relations/:relationId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('relationId') relationId: string,
    @Body() dto: UpdatePlayerRelationDto,
  ) {
    return this.relationsService.updateForPlayer(
      requirePlayerCharacterId(user),
      relationId,
      dto,
    );
  }

  @Delete('me/relations/:relationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('relationId') relationId: string,
  ): Promise<void> {
    await this.relationsService.deleteForPlayer(
      requirePlayerCharacterId(user),
      relationId,
    );
  }
}
