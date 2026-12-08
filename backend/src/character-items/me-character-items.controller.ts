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
import { CharacterItemsService } from './character-items.service';
import {
  CreateInventoryItemDto,
  UpdateInventoryItemDto,
} from './dto/inventory-item.dto';
import { CreateSkillDto, UpdateSkillDto } from './dto/skill.dto';
import { CreateSpellDto, UpdateSpellDto } from './dto/spell.dto';
import {
  CreateStatusEffectDto,
  UpdateStatusEffectDto,
} from './dto/status-effect.dto';

@Roles('PLAYER')
@Controller('me')
export class MeCharacterItemsController {
  constructor(private readonly characterItemsService: CharacterItemsService) {}

  @Post('skills')
  createSkill(@CurrentUser() user: AuthUser, @Body() dto: CreateSkillDto) {
    return this.characterItemsService.createSkill(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Patch('skills/:skillId')
  updateSkill(
    @CurrentUser() user: AuthUser,
    @Param('skillId') skillId: string,
    @Body() dto: UpdateSkillDto,
  ) {
    return this.characterItemsService.updateSkill(
      skillId,
      dto,
      requirePlayerCharacterId(user),
    );
  }

  @Delete('skills/:skillId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSkill(
    @CurrentUser() user: AuthUser,
    @Param('skillId') skillId: string,
  ): Promise<void> {
    await this.characterItemsService.deleteSkill(
      skillId,
      requirePlayerCharacterId(user),
    );
  }

  @Post('spells')
  createSpell(@CurrentUser() user: AuthUser, @Body() dto: CreateSpellDto) {
    return this.characterItemsService.createSpell(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Patch('spells/:spellId')
  updateSpell(
    @CurrentUser() user: AuthUser,
    @Param('spellId') spellId: string,
    @Body() dto: UpdateSpellDto,
  ) {
    return this.characterItemsService.updateSpell(
      spellId,
      dto,
      requirePlayerCharacterId(user),
    );
  }

  @Delete('spells/:spellId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSpell(
    @CurrentUser() user: AuthUser,
    @Param('spellId') spellId: string,
  ): Promise<void> {
    await this.characterItemsService.deleteSpell(
      spellId,
      requirePlayerCharacterId(user),
    );
  }

  @Post('effects')
  createStatusEffect(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateStatusEffectDto,
  ) {
    return this.characterItemsService.createStatusEffect(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Patch('effects/:effectId')
  updateStatusEffect(
    @CurrentUser() user: AuthUser,
    @Param('effectId') effectId: string,
    @Body() dto: UpdateStatusEffectDto,
  ) {
    return this.characterItemsService.updateStatusEffect(
      effectId,
      dto,
      requirePlayerCharacterId(user),
    );
  }

  @Delete('effects/:effectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteStatusEffect(
    @CurrentUser() user: AuthUser,
    @Param('effectId') effectId: string,
  ): Promise<void> {
    await this.characterItemsService.deleteStatusEffect(
      effectId,
      requirePlayerCharacterId(user),
    );
  }

  @Post('inventory')
  createInventoryItem(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateInventoryItemDto,
  ) {
    return this.characterItemsService.createInventoryItem(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Patch('inventory/:itemId')
  updateInventoryItem(
    @CurrentUser() user: AuthUser,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.characterItemsService.updateInventoryItem(
      itemId,
      dto,
      requirePlayerCharacterId(user),
    );
  }

  @Delete('inventory/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteInventoryItem(
    @CurrentUser() user: AuthUser,
    @Param('itemId') itemId: string,
  ): Promise<void> {
    await this.characterItemsService.deleteInventoryItem(
      itemId,
      requirePlayerCharacterId(user),
    );
  }
}
