import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ALLOW_QUERY_TOKEN_KEY } from './allow-query-token.decorator';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';
import { IS_PUBLIC_KEY } from './public.decorator';

@Injectable()
export class TokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const allowQueryToken = this.reflector.getAllAndOverride<boolean>(
      ALLOW_QUERY_TOKEN_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const rawHeader = request.headers['x-access-token'];
    let token =
      typeof rawHeader === 'string' && rawHeader.trim().length > 0
        ? rawHeader
        : undefined;

    if (!token && allowQueryToken) {
      const rawQuery = request.query?.token;
      if (typeof rawQuery === 'string' && rawQuery.trim().length > 0) {
        token = rawQuery;
      }
    }

    if (!token) {
      throw new UnauthorizedException('Missing access token');
    }

    const user = await this.authService.resolveToken(token);
    if (!user) {
      throw new UnauthorizedException('Invalid access token');
    }

    request.user = user;
    request.accessToken = token;
    return true;
  }
}
