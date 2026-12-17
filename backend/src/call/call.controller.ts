import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { CallService } from './call.service';
import { UpdateCallPresenceDto } from './dto/update-call-presence.dto';

@Controller('call')
export class CallController {
  constructor(private readonly callService: CallService) {}

  @Get('status')
  getStatus() {
    return this.callService.getStatus();
  }

  @Post('token')
  @HttpCode(HttpStatus.OK)
  createToken(@CurrentUser() user: AuthUser) {
    return this.callService.createJoinToken(user);
  }

  @Post('presence')
  @HttpCode(HttpStatus.OK)
  updatePresence(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateCallPresenceDto,
  ) {
    return this.callService.updatePresence(
      user,
      dto.inCall,
      dto.clientId,
      dto.isRecording ?? false,
    );
  }
}
