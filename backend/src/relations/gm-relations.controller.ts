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
import { Roles } from '../auth/roles.decorator';
import { CreateGmRelationDto } from './dto/create-gm-relation.dto';
import { UpdateGmRelationDto } from './dto/update-gm-relation.dto';
import { RelationsService } from './relations.service';

@Roles('GM')
@Controller('gm/relations')
export class GmRelationsController {
  constructor(private readonly relationsService: RelationsService) {}

  @Get()
  findAll() {
    return this.relationsService.findAllForGm();
  }

  @Post()
  create(@Body() dto: CreateGmRelationDto) {
    return this.relationsService.createForGm(dto);
  }

  @Patch(':relationId')
  update(
    @Param('relationId') relationId: string,
    @Body() dto: UpdateGmRelationDto,
  ) {
    return this.relationsService.updateForGm(relationId, dto);
  }

  @Delete(':relationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('relationId') relationId: string): Promise<void> {
    await this.relationsService.deleteForGm(relationId);
  }
}
