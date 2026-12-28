import { Body, Controller, Get, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, NoCompany, Public } from '../../common/auth/decorators';
import { AuthService } from './auth.service';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendOtpDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from './dto/auth.dto';

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(200)
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.auth.verifyRegistration(dto.email, dto.code);
  }

  @Public()
  @Post('resend-otp')
  @HttpCode(200)
  resendOtp(@Body() dto: ResendOtpDto) {
    return this.auth.resendOtp(dto.email);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refresh_token);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() _dto: ForgotPasswordDto) {
    // MVP: token delivery (email) out of scope — always return ok to avoid enumeration.
    return { ok: true };
  }

  @ApiBearerAuth()
  @NoCompany()
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@CurrentUser() user: { id: string }, @Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(user.id, dto.password);
    return { ok: true };
  }

  @ApiBearerAuth()
  @NoCompany()
  @Get('me')
  me(@CurrentUser() user: { id: string }) {
    if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Login diperlukan' });
    return this.auth.me(user.id);
  }
}
