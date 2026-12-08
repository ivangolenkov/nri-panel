import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { type AuthUser, requirePlayerCharacterId } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import { MAX_AVATAR_FILE_SIZE } from '../uploads/avatars.service';
import { CharactersService } from './characters.service';
import { SpendStatDto } from './dto/spend-stat.dto';
import { UpdateCharacterDto } from './dto/update-character.dto';

@Roles('PLAYER')
@Controller('me')
export class MeController {
  constructor(private readonly charactersService: CharactersService) {}

  @Get()
  getMe(@CurrentUser() user: AuthUser) {
    return this.charactersService.findMe(requirePlayerCharacterId(user));
  }

  @Patch()
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateCharacterDto) {
    return this.charactersService.updateForPlayer(
      requirePlayerCharacterId(user),
      dto,
    );
  }

  @Post('level-up')
  @HttpCode(HttpStatus.OK)
  levelUp(@CurrentUser() user: AuthUser) {
    return this.charactersService.levelUpForPlayer(
      requirePlayerCharacterId(user),
    );
  }

  @Post('avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_AVATAR_FILE_SIZE },
    }),
  )
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.charactersService.uploadAvatarForPlayer(
      requirePlayerCharacterId(user),
      file,
    );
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
