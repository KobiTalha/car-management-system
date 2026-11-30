import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../enums/user-role.enum';

export const ROLES_KEY = 'roles';

/** Restricts a route to the given roles, e.g. @Roles(UserRole.ADMIN). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
