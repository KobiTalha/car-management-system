import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { SafeUser, User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshToken } from './entities/refresh-token.entity';

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  /** Access-token lifetime in seconds (matches JWT_EXPIRES_IN in the default config). */
  expiresIn: string;
  user: SafeUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponse> {
    // Role is never taken from the request — new accounts are always "user".
    const user = await this.usersService.createUser({
      name: dto.name, email: dto.email, password: dto.password,
    });
    return this.issueTokens(user);
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.usersService.findByEmail(dto.email);
    // Same error for unknown email and wrong password (no account enumeration).
    if (!user || !(await bcrypt.compare(dto.password, user.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueTokens(user);
  }

  /**
   * Rotating refresh: the presented token is revoked and a brand-new
   * access + refresh pair is issued. Reusing an old token fails with 401.
   */
  async refresh(rawToken: string): Promise<AuthResponse> {
    const stored = await this.refreshTokens.findOneBy({ tokenHash: this.hash(rawToken) });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    const user = await this.usersService.findById(stored.userId);
    if (!user) throw new UnauthorizedException('Invalid or expired refresh token');

    stored.revokedAt = new Date();
    await this.refreshTokens.save(stored);
    return this.issueTokens(user);
  }

  /** Revokes the presented refresh token (sign out of this session). */
  async logout(rawToken: string): Promise<void> {
    const stored = await this.refreshTokens.findOneBy({ tokenHash: this.hash(rawToken) });
    if (stored && !stored.revokedAt) {
      stored.revokedAt = new Date();
      await this.refreshTokens.save(stored);
    }
  }

  /** Revokes every session of a user (e.g. after a password change). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.refreshTokens.update({ userId }, { revokedAt: new Date() });
  }

  private async issueTokens(user: User): Promise<AuthResponse> {
    const rawRefresh = randomBytes(64).toString('hex');
    const days = this.config.get<number>('REFRESH_TOKEN_EXPIRES_DAYS', 7);
    await this.refreshTokens.save(
      this.refreshTokens.create({
        userId: user.id,
        tokenHash: this.hash(rawRefresh),
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
      }),
    );
    return {
      accessToken: this.jwtService.sign({ sub: user.id, email: user.email, role: user.role }),
      refreshToken: rawRefresh,
      tokenType: 'Bearer',
      expiresIn: this.config.get<string>('JWT_EXPIRES_IN', '15m'),
      user: UsersService.toSafeUser(user),
    };
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
