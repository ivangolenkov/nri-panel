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

@Roles('GM')
@Controller('gm')
export class GmCharacterItemsController {
  constructor(private readonly characterItemsService: CharacterItemsService) {}

  @Post('characters/:id/skills')
  createSkill(@Param('id') characterId: string, @Body() dto: CreateSkillDto) {
    return this.characterItemsService.createSkill(characterId, dto);
  }

  @Patch('skills/:skillId')
  updateSkill(@Param('skillId') skillId: string, @Body() dto: UpdateSkillDto) {
    return this.characterItemsService.updateSkill(skillId, dto);
  }

  @Delete('skills/:skillId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSkill(@Param('skillId') skillId: string): Promise<void> {
    await this.characterItemsService.deleteSkill(skillId);
  }

  @Post('characters/:id/spells')
  createSpell(@Param('id') characterId: string, @Body() dto: CreateSpellDto) {
    return this.characterItemsService.createSpell(characterId, dto);
  }

  @Patch('spells/:spellId')
  updateSpell(@Param('spellId') spellId: string, @Body() dto: UpdateSpellDto) {
    return this.characterItemsService.updateSpell(spellId, dto);
  }

  @Delete('spells/:spellId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSpell(@Param('spellId') spellId: string): Promise<void> {
    await this.characterItemsService.deleteSpell(spellId);
  }

  @Post('characters/:id/effects')
  createStatusEffect(
    @Param('id') characterId: string,
    @Body() dto: CreateStatusEffectDto,
  ) {
    return this.characterItemsService.createStatusEffect(characterId, dto);
  }

  @Patch('effects/:effectId')
  updateStatusEffect(
    @Param('effectId') effectId: string,
    @Body() dto: UpdateStatusEffectDto,
  ) {
    return this.characterItemsService.updateStatusEffect(effectId, dto);
  }

  @Delete('effects/:effectId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteStatusEffect(@Param('effectId') effectId: string): Promise<void> {
    await this.characterItemsService.deleteStatusEffect(effectId);
  }

  @Post('characters/:id/inventory')
  createInventoryItem(
    @Param('id') characterId: string,
    @Body() dto: CreateInventoryItemDto,
  ) {
    return this.characterItemsService.createInventoryItem(characterId, dto);
  }

  @Patch('inventory/:itemId')
  updateInventoryItem(
    @Param('itemId') itemId: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.characterItemsService.updateInventoryItem(itemId, dto);
  }

  @Delete('inventory/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteInventoryItem(@Param('itemId') itemId: string): Promise<void> {
    await this.characterItemsService.deleteInventoryItem(itemId);
  }
}
