import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { CallController } from './call.controller';
import { CallService } from './call.service';
import { GmCallController } from './gm-call.controller';
import { LiveKitTokenService } from './livekit-token.service';

@Module({
  imports: [EventsModule],
  controllers: [CallController, GmCallController],
  providers: [LiveKitTokenService, CallService],
  exports: [CallService],
})
export class CallModule {}
