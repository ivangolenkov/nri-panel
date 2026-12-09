import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { ImportSessionDto } from './dto/import-session.dto';
import {
  RestoreSessionResult,
  SessionService,
  SessionSnapshotV1,
} from './session.service';

@Controller('gm/session')
@Roles('GM')
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Get('export')
  @Header('Cache-Control', 'no-store')
  exportSession(): Promise<SessionSnapshotV1> {
    return this.sessionService.exportSession();
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  importSession(@Body() dto: ImportSessionDto): Promise<RestoreSessionResult> {
    return this.sessionService.importSession(dto);
  }
}
