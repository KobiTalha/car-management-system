import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { Repository } from 'typeorm';
import { UserRole } from '../common/enums/user-role.enum';
import { SafeUser, User } from './entities/user.entity';

export const SALT_ROUNDS = 10;

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  /** Seed a demo admin + user on first startup (dev only — change these passwords!). */
  async onModuleInit() {
    // Seeding is a dev convenience: on by default outside production,
    // in production only when DB_SEED=true is set explicitly.
    const seedEnabled =
      process.env.DB_SEED === 'true' ||
      (process.env.DB_SEED !== 'false' && process.env.NODE_ENV !== 'production');
    if (!seedEnabled) return;
    if ((await this.usersRepository.count()) > 0) return;

    await this.createUser({
      name: 'Admin', email: 'admin@example.com', password: 'Admin123!', role: UserRole.ADMIN,
    });
    await this.createUser({
      name: 'Demo User', email: 'user@example.com', password: 'User123!', role: UserRole.USER,
    });
    this.logger.warn(
      'Seeded demo accounts admin@example.com / Admin123! and user@example.com / User123! — change them in production',
    );
  }

  /** Creates a user with a hashed password. Throws 409 if the email is taken. */
  async createUser(input: {
    name: string; email: string; password: string; role?: UserRole;
  }): Promise<User> {
    const email = input.email.toLowerCase();
    if (await this.usersRepository.existsBy({ email })) {
      throw new ConflictException(`A user with email "${email}" already exists`);
    }
    const hashed = await bcrypt.hash(input.password, SALT_ROUNDS);
    return this.usersRepository.save(
      this.usersRepository.create({
        name: input.name,
        email,
        password: hashed,
        role: input.role ?? UserRole.USER,
      }),
    );
  }

  findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ email: email.toLowerCase() });
  }

  findById(id: string): Promise<User | null> {
    return this.usersRepository.findOneBy({ id });
  }

  /** Strip the password hash before a user leaves the API. */
  static toSafeUser(user: User): SafeUser {
    const { password, ...safe } = user;
    void password;
    return safe;
  }
}
