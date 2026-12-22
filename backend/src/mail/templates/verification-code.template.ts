import { emailLayout } from './email-layout.template';

export function verificationCodeTemplate(code: string, expiryMinutes: number): string {
  return emailLayout(`
    <h1 style="margin:0 0 16px;font-size:24px">Verify your Artist Arena email</h1>
    <p style="font-size:16px;line-height:1.5">Enter this code to finish creating your account:</p>
    <p style="margin:24px 0;padding:16px;background:#fff7ed;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px">${code}</p>
    <p style="font-size:14px;line-height:1.5;color:#57534e">This code expires in ${expiryMinutes} minutes. If you did not request it, you can ignore this email.</p>
  `);
}
