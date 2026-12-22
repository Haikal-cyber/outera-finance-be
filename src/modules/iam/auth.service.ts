import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.app_user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new BadRequestException({ code: 'EMAIL_TAKEN', message: 'Email sudah terdaftar' });
    }

    const slug = `${dto.tenant_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${randomUUID().slice(0, 6)}`;
    const result = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: dto.tenant_name, slug },
      });
      const ownerRole = await tx.role.create({
        data: { tenant_id: tenant.id, name: 'owner', is_system: true },
      });
      const user = await tx.app_user.create({
        data: {
          tenant_id: tenant.id,
          email: dto.email,
          password_hash: await bcrypt.hash(dto.password, 10),
          full_name: dto.full_name,
        },
      });
      return { tenant, ownerRole, user };
    });

    return this.issueTokens(result.user.id, result.user.email, result.user.full_name);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.app_user.findUnique({ where: { email: dto.email } });
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Email atau password salah' });
    }
    const ok = await bcrypt.compare(dto.password, user.password_hash);
    if (!ok) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Email atau password salah' });
    }
    await this.prisma.app_user.update({ where: { id: user.id }, data: { last_login_at: new Date() } });
    return this.issueTokens(user.id, user.email, user.full_name);
  }

  async refresh(refreshToken: string) {
    const hash = this.hashToken(refreshToken);
    const stored = await this.prisma.refresh_token.findUnique({ where: { token_hash: hash }, include: { user: true } });
    if (!stored || stored.revoked_at || stored.expires_at < new Date()) {
      throw new UnauthorizedException({ code: 'INVALID_REFRESH', message: 'Refresh token tidak valid' });
    }
    await this.prisma.refresh_token.update({ where: { id: stored.id }, data: { revoked_at: new Date() } });
    return this.issueTokens(stored.user.id, stored.user.email, stored.user.full_name);
  }

  async me(userId: string) {
    const user = await this.prisma.app_user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          where: { deleted_at: null },
          include: { company: true, role: true },
        },
      },
    });
    if (!user) throw new UnauthorizedException({ code: 'NOT_FOUND', message: 'User tidak ditemukan' });
    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      companies: user.memberships.map((m) => ({
        id: m.company.id,
        name: m.company.name,
        role: m.role.name,
      })),
    };
  }

  async resetPassword(userId: string, newPassword: string) {
    await this.prisma.app_user.update({
      where: { id: userId },
      data: { password_hash: await bcrypt.hash(newPassword, 10) },
    });
    await this.prisma.refresh_token.updateMany({ where: { user_id: userId }, data: { revoked_at: new Date() } });
  }

  private async issueTokens(userId: string, email: string, name: string) {
    const accessTtl = Number(this.config.get('JWT_ACCESS_TTL', 900));
    const refreshTtl = Number(this.config.get('JWT_REFRESH_TTL', 2592000));

    const access_token = await this.jwt.signAsync(
      { sub: userId, email, name },
      { expiresIn: accessTtl },
    );
    const refresh_token = `${randomUUID()}${randomUUID()}`.replace(/-/g, '');
    await this.prisma.refresh_token.create({
      data: {
        user_id: userId,
        token_hash: this.hashToken(refresh_token),
        expires_at: new Date(Date.now() + refreshTtl * 1000),
      },
    });
    return { access_token, refresh_token, token_type: 'Bearer', expires_in: accessTtl };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
