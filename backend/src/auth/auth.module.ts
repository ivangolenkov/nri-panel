import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RolesGuard } from './roles.guard';
import { TokenGuard } from './token.guard';

@Module({
  providers: [AuthService, TokenGuard, RolesGuard],
  exports: [AuthService, TokenGuard, RolesGuard],
})
export class AuthModule {}
