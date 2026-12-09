import { Module } from '@nestjs/common';
import { AvatarsService } from '../uploads/avatars.service';
import { SessionController } from './session.controller';
import { SessionService } from './session.service';

@Module({
  controllers: [SessionController],
  providers: [SessionService, AvatarsService],
})
export class SessionModule {}
