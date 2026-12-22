import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';

const settings: Record<string, string> = {
  GMAIL_CLIENT_ID: 'test-client-id',
  GMAIL_CLIENT_SECRET: 'test-client-secret',
  GMAIL_REFRESH_TOKEN: 'test-refresh-token',
  MAIL_FROM: 'Artist Arena <sender@gmail.com>',
};

function createService(configValues = settings): MailService {
  const config = {
    get: jest.fn((key: string) => configValues[key]),
  };
  return new MailService(config as unknown as ConfigService);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('MailService Gmail API delivery', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('refreshes Google credentials and sends a base64url MIME message', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-access-token' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'message-id' }));
    const service = createService();

    await expect(
      service.send({
        to: 'artist@example.com',
        subject: 'Verify your Artist Arena email',
        html: '<p>Test message</p>',
      }),
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://oauth2.googleapis.com/token',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-access-token',
        }),
      }),
    );

    const tokenRequestBody = fetchMock.mock.calls[0][1]?.body;
    let tokenParameters: URLSearchParams;
    if (tokenRequestBody instanceof URLSearchParams) {
      tokenParameters = tokenRequestBody;
    } else if (typeof tokenRequestBody === 'string') {
      tokenParameters = new URLSearchParams(tokenRequestBody);
    } else {
      throw new Error('OAuth token request body was not URL-encoded');
    }
    expect(tokenParameters.get('client_id')).toBe('test-client-id');
    expect(tokenParameters.get('client_secret')).toBe('test-client-secret');
    expect(tokenParameters.get('refresh_token')).toBe('test-refresh-token');

    const requestBody = fetchMock.mock.calls[1][1]?.body;
    if (typeof requestBody !== 'string') {
      throw new Error('Gmail API request body was not a string');
    }
    const gmailPayload: { raw: string } = JSON.parse(requestBody);
    const mimeMessage = Buffer.from(gmailPayload.raw, 'base64url').toString(
      'utf8',
    );

    expect(mimeMessage).toContain(
      'From: =?UTF-8?B?QXJ0aXN0IEFyZW5h?= <sender@gmail.com>',
    );
    expect(mimeMessage).toContain('To: artist@example.com');
    expect(mimeMessage).toContain('Subject: =?UTF-8?B?');
    expect(mimeMessage).toContain(
      Buffer.from('<p>Test message</p>').toString('base64'),
    );
  });

  it('reports Gmail delivery failures without exposing provider details', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ access_token: 'test-access-token' }))
      .mockResolvedValueOnce(jsonResponse({ error: 'permission denied' }, 403));
    const service = createService();

    await expect(
      service.send({
        to: 'artist@example.com',
        subject: 'Verification',
        html: '<p>Test</p>',
      }),
    ).rejects.toThrow(
      new ServiceUnavailableException(
        'Could not deliver the email. You can request another verification code.',
      ),
    );
  });

  it('rejects missing Gmail configuration before making network requests', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    const service = createService({
      GMAIL_CLIENT_ID: '',
      GMAIL_CLIENT_SECRET: '',
      GMAIL_REFRESH_TOKEN: '',
      MAIL_FROM: '',
    });

    await expect(
      service.send({
        to: 'artist@example.com',
        subject: 'Verification',
        html: '<p>Test</p>',
      }),
    ).rejects.toThrow(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
