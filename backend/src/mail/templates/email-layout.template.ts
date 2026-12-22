export function emailLayout(content: string): string {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#3a1c0e">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e7e5e4">
          <tr><td style="padding:32px">${content}</td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}
