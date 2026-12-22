import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface GmailSettings {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  from: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class MailService {
  constructor(private readonly config: ConfigService) {}

  async send(message: MailMessage): Promise<void> {
    const settings = this.getSettings();

    try {
      const accessToken = await this.getAccessToken(settings);
      const response = await fetch(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            raw: this.encodeRawMessage(settings.from, message),
          }),
        },
      );

      if (!response.ok) {
        throw new Error('Gmail API rejected the message');
      }
    } catch {
      throw new ServiceUnavailableException(
        'Could not deliver the email. You can request another verification code.',
      );
    }
  }

  private getSettings(): GmailSettings {
    const clientId = this.config.get<string>('GMAIL_CLIENT_ID')?.trim();
    const clientSecret = this.config
      .get<string>('GMAIL_CLIENT_SECRET')
      ?.trim();
    const refreshToken = this.config
      .get<string>('GMAIL_REFRESH_TOKEN')
      ?.trim();
    const from = this.config.get<string>('MAIL_FROM')?.trim();

    if (!clientId || !clientSecret || !refreshToken || !from) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured. Please try again later.',
      );
    }

    return {
      clientId,
      clientSecret,
      refreshToken,
      from: this.formatFromAddress(from),
    };
  }

  private async getAccessToken(settings: GmailSettings): Promise<string> {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        refresh_token: settings.refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!response.ok) {
      throw new Error('Google OAuth token request failed');
    }

    const tokenResponse: unknown = await response.json();
    if (
      typeof tokenResponse !== 'object' ||
      tokenResponse === null ||
      !('access_token' in tokenResponse) ||
      typeof tokenResponse.access_token !== 'string'
    ) {
      throw new Error('Google OAuth response did not contain an access token');
    }

    return tokenResponse.access_token;
  }

  private encodeRawMessage(
    from: string,
    message: MailMessage,
  ): string {
    if (
      /[\r\n]/.test(message.to) ||
      !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(message.to)
    ) {
      throw new Error('Invalid recipient address');
    }

    const html = Buffer.from(message.html, 'utf8').toString('base64');
    const wrappedHtml = html.match(/.{1,76}/g)?.join('\r\n') ?? '';
    const mimeMessage = [
      `From: ${from}`,
      `To: ${message.to}`,
      `Subject: ${this.encodeHeader(message.subject)}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrappedHtml,
    ].join('\r\n');

    return Buffer.from(mimeMessage, 'utf8').toString('base64url');
  }

  private formatFromAddress(value: string): string {
    if (/[\r\n]/.test(value)) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured. Please try again later.',
      );
    }

    const match = /^(.*?)\s*<([^<>]+)>$/.exec(value.trim());
    const address = match ? match[2].trim() : value.trim();
    const displayName = match?.[1].trim().replace(/^"(.*)"$/, '$1');

    if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(address)) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured. Please try again later.',
      );
    }

    return displayName
      ? `${this.encodeHeader(displayName)} <${address}>`
      : address;
  }

  private encodeHeader(value: string): string {
    if (/[\r\n]/.test(value)) {
      throw new Error('Invalid email header');
    }

    return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
  }
}
