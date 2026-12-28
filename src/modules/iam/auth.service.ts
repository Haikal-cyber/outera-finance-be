import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomInt, randomUUID } from 'crypto';
import { MailService } from '../../common/mail/mail.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 menit
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.app_user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new BadRequestException({ code: 'EMAIL_TAKEN', message: 'Email sudah terdaftar' });
    }

    const last = await this.prisma.email_otp.findFirst({
      where: { email: dto.email, purpose: 'register' },
      orderBy: { created_at: 'desc' },
    });
    const resendIn = this.resendIn(last?.created_at);
    if (resendIn > 0) return { otp_required: true, resend_in: resendIn };

    const password_hash = await bcrypt.hash(dto.password, 10);
    await this.createOtp(dto.email, 'register', {
      password_hash,
      full_name: dto.full_name,
      tenant_name: dto.tenant_name,
    });
    return { otp_required: true, resend_in: OTP_RESEND_COOLDOWN_MS / 1000 };
  }

  async verifyRegistration(email: string, code: string) {
    const otp = await this.prisma.email_otp.findFirst({
      where: { email, purpose: 'register', consumed_at: null },
      orderBy: { created_at: 'desc' },
    });
    if (!otp || otp.expires_at < new Date()) {
      throw new BadRequestException({ code: 'OTP_EXPIRED', message: 'Kode kedaluwarsa — kirim ulang kode baru' });
    }
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw new BadRequestException({ code: 'OTP_INVALID', message: 'Terlalu banyak percobaan — kirim ulang kode baru' });
    }
    if (this.hashToken(code) !== otp.code_hash) {
      await this.prisma.email_otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException({ code: 'OTP_INVALID', message: 'Kode verifikasi salah' });
    }

    const existing = await this.prisma.app_user.findUnique({ where: { email } });
    if (existing) {
      throw new BadRequestException({ code: 'EMAIL_TAKEN', message: 'Email sudah terdaftar' });
    }

    const payload = otp.payload as { password_hash: string; full_name: string; tenant_name: string };
    const user = await this.provisionTenant(email, payload);
    await this.prisma.email_otp.update({ where: { id: otp.id }, data: { consumed_at: new Date() } });
    return this.issueTokens(user.id, user.email, user.full_name);
  }

  async resendOtp(email: string) {
    const existing = await this.prisma.app_user.findUnique({ where: { email } });
    if (existing) return { ok: true, resend_in: 0 };
    const last = await this.prisma.email_otp.findFirst({
      where: { email, purpose: 'register' },
      orderBy: { created_at: 'desc' },
    });
    if (!last) return { ok: true, resend_in: 0 };
    const resendIn = this.resendIn(last.created_at);
    if (resendIn > 0) return { ok: true, resend_in: resendIn };

    await this.createOtp(email, 'register', last.payload as Prisma.InputJsonValue);
    return { ok: true, resend_in: OTP_RESEND_COOLDOWN_MS / 1000 };
  }

  private resendIn(createdAt?: Date) {
    if (!createdAt) return 0;
    return Math.max(0, Math.ceil((createdAt.getTime() + OTP_RESEND_COOLDOWN_MS - Date.now()) / 1000));
  }

  private async createOtp(email: string, purpose: string, payload: Prisma.InputJsonValue) {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.prisma.email_otp.updateMany({
      where: { email, purpose, consumed_at: null },
      data: { consumed_at: new Date() },
    });
    await this.prisma.email_otp.create({
      data: {
        email,
        purpose,
        code_hash: this.hashToken(code),
        payload,
        expires_at: new Date(Date.now() + OTP_TTL_MS),
      },
    });
    await this.mail.send(
      email,
      'Kode verifikasi Outera',
      `Kode verifikasi Anda: ${code}\n\nBerlaku 10 menit. Abaikan email ini jika Anda tidak mendaftar Outera.`,
      `<p>Kode verifikasi Outera Anda:</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;font-family:monospace">${code}</p>
<p style="color:#666">Berlaku 10 menit. Abaikan email ini jika Anda tidak mendaftar Outera.</p>`,
    );
  }

  private async provisionTenant(
    email: string,
    payload: { password_hash: string; full_name: string; tenant_name: string },
  ) {
    const slug = `${payload.tenant_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${randomUUID().slice(0, 6)}`;
    const { user } = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: { name: payload.tenant_name, slug },
      });
      await tx.role.create({
        data: { tenant_id: tenant.id, name: 'owner', is_system: true },
      });
      const user = await tx.app_user.create({
        data: {
          tenant_id: tenant.id,
          email,
          password_hash: payload.password_hash,
          full_name: payload.full_name,
        },
      });
      return { user };
    });
    return user;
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
