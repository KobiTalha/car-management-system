import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { SafeUser } from '../../users/entities/user.entity';

/** Injects the authenticated user (set by JwtStrategy) into a handler. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SafeUser => {
    return ctx.switchToHttp().getRequest().user;
  },
);
