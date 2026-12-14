import { Body, Controller, Patch } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { CallService } from './call.service';
import { UpdateCallPinDto } from './dto/update-call-pin.dto';

@Controller('gm/call')
@Roles('GM')
export class GmCallController {
  constructor(private readonly callService: CallService) {}

  @Patch('pin')
  updatePinnedParticipant(@Body() dto: UpdateCallPinDto) {
    return this.callService.updatePinnedParticipant(dto.identity);
  }
}
