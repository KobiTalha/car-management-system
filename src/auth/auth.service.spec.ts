import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { UserRole } from '../common/enums/user-role.enum';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';

class FakeRefreshTokenRepository {
  tokens: RefreshToken[] = [];
  create(dto: Partial<RefreshToken>) { return { ...dto } as RefreshToken; }
  async save(entity: RefreshToken) {
    if (!entity.id) {
      entity.id = `rt-${this.tokens.length + 1}`;
      entity.createdAt = new Date();
      entity.revokedAt = null;
      this.tokens.push(entity);
    }
    return entity;
  }
  async findOneBy(where: { tokenHash: string }) {
    return this.tokens.find((t) => t.tokenHash === where.tokenHash) ?? null;
  }
  async update(where: { userId: string }, partial: Partial<RefreshToken>) {
    this.tokens.filter((t) => t.userId === where.userId).forEach((t) => Object.assign(t, partial));
    return { affected: 1 };
  }
}

describe('AuthService', () => {
  let auth: AuthService;
  let stored: User;
  let refreshRepo: FakeRefreshTokenRepository;

  const fakeUsersService = {
    createUser: jest.fn(async (input: { name: string; email: string; password: string }) => {
      stored = {
        id: '00000000-0000-4000-a000-000000000001',
        name: input.name,
        email: input.email.toLowerCase(),
        password: await bcrypt.hash(input.password, 4),
        role: UserRole.USER,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as User;
      return stored;
    }),
    findByEmail: jest.fn(async (email: string) =>
      stored && stored.email === email.toLowerCase() ? stored : null,
    ),
    findById: jest.fn(async (id: string) => (stored && stored.id === id ? stored : null)),
  };

  const fakeConfig = { get: (_key: string, def?: unknown) => def } as unknown as ConfigService;

  beforeEach(async () => {
    jest.clearAllMocks();
    refreshRepo = new FakeRefreshTokenRepository();
    const jwt = new JwtService({ secret: 'test-secret', signOptions: { expiresIn: '1h' } });
    auth = new AuthService(
      fakeUsersService as unknown as UsersService, jwt, fakeConfig, refreshRepo as never,
    );
    await auth.register({ name: 'Jane', email: 'Jane@Example.com', password: 'Password123!' });
  });

  it('register returns tokens and a user without the password hash', async () => {
    const res = await auth.register({ name: 'John', email: 'john@example.com', password: 'Password123!' });
    expect(res.accessToken).toEqual(expect.any(String));
    expect(res.refreshToken).toEqual(expect.any(String));
    expect(res.user.email).toBe('john@example.com');
    expect((res.user as unknown as Record<string, unknown>).password).toBeUndefined();
    expect(stored.password).not.toBe('Password123!');
  });

  it('only the SHA-256 hash of the refresh token is stored', async () => {
    const res = await auth.login({ email: 'jane@example.com', password: 'Password123!' });
    const hashes = refreshRepo.tokens.map((t) => t.tokenHash);
    expect(hashes).toContain(createHash('sha256').update(res.refreshToken).digest('hex'));
    expect(hashes).not.toContain(res.refreshToken);
  });

  it('register always creates a plain user (no role escalation)', async () => {
    expect(fakeUsersService.createUser).toHaveBeenCalledWith(
      expect.not.objectContaining({ role: expect.anything() }),
    );
  });

  it('login succeeds with the right password and issues a verifiable token', async () => {
    const res = await auth.login({ email: 'jane@example.com', password: 'Password123!' });
    const jwt = new JwtService({ secret: 'test-secret' });
    const payload = jwt.verify(res.accessToken);
    expect(payload.sub).toBe(stored.id);
    expect(payload.role).toBe(UserRole.USER);
  });

  it('login rejects a wrong password and an unknown email with 401', async () => {
    await expect(
      auth.login({ email: 'jane@example.com', password: 'WrongPass1!' }),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      auth.login({ email: 'nobody@example.com', password: 'Password123!' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('refresh rotates: new pair works, the old refresh token is dead', async () => {
    const first = await auth.login({ email: 'jane@example.com', password: 'Password123!' });
    const second = await auth.refresh(first.refreshToken);
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(second.accessToken).toEqual(expect.any(String));
    // Reusing the rotated-out token must fail
    await expect(auth.refresh(first.refreshToken)).rejects.toThrow(UnauthorizedException);
    // And an unknown token fails too
    await expect(auth.refresh('deadbeef'.repeat(16))).rejects.toThrow(UnauthorizedException);
  });

  it('logout revokes the refresh token', async () => {
    const res = await auth.login({ email: 'jane@example.com', password: 'Password123!' });
    await auth.logout(res.refreshToken);
    await expect(auth.refresh(res.refreshToken)).rejects.toThrow(UnauthorizedException);
  });
});
