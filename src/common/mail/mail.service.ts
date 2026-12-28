import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Kirim email transaksional via Mailgun HTTPS API.
 * Tanpa dependency tambahan — pakai fetch bawaan Node.
 * Bila MAILGUN_API_KEY kosong (dev lokal), email hanya di-log.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  private get enabled() {
    return Boolean(this.config.get<string>('MAILGUN_API_KEY'));
  }

  async send(to: string, subject: string, text: string, html?: string) {
    const apiKey = this.config.get<string>('MAILGUN_API_KEY');
    const domain = this.config.get<string>('MAILGUN_DOMAIN', 'outera.id');
    const baseUrl = this.config.get<string>('MAILGUN_BASE_URL', 'https://api.mailgun.net');

    if (!apiKey) {
      this.logger.warn(`MAILGUN_API_KEY kosong — email ke ${to} tidak dikirim. Subject: ${subject} | ${text}`);
      return;
    }

    const body = new URLSearchParams({
      from: `Outera <noreply@${domain}>`,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
    });

    const res = await fetch(`${baseUrl}/v3/${domain}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`api:${apiKey}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    if (!res.ok) {
      const detail = await res.text();
      this.logger.error(`Mailgun gagal (${res.status}) ke ${to}: ${detail}`);
      throw new ServiceUnavailableException({
        code: 'MAIL_FAILED',
        message: 'Gagal mengirim email. Coba lagi beberapa saat.',
      });
    }
    this.logger.log(`Email terkirim ke ${to}: ${subject}`);
  }

  isEnabled() {
    return this.enabled;
  }
}
