const NAVY = '#071B3D';
const GOLD = '#FFC34D';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Wraps a plain-text message in the DataNexaPro email design: navy header with the name, a white card, a big box for a
 * 6-digit code (if the message has one), and a small footer. The plain text is still sent alongside as the fallback.
 */
export function renderEmail(subject: string, text: string): string {
  const code = /\bcode\b/i.test(`${subject} ${text}`) ? text.match(/\b(\d{6})\b/)?.[1] : undefined;
  const paragraphs = text.trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1F2A44;">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  const codeBox = code
    ? `<div style="margin:6px 0 18px;text-align:center;"><div style="display:inline-block;background:#FFF7E0;border:1px solid ${GOLD};border-radius:12px;padding:14px 28px;font-size:32px;font-weight:800;letter-spacing:8px;color:${NAVY};">${esc(code)}</div></div>`
    : '';
  return `<!doctype html><html><body style="margin:0;padding:0;background:#EEF2F8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2F8;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="background:${NAVY};border-radius:16px 16px 0 0;padding:22px 28px;">
<span style="font-family:Arial,Helvetica,sans-serif;font-size:24px;font-weight:800;color:#FFFFFF;letter-spacing:-0.3px;">Data<span style="color:${GOLD};">Nexa</span>Pro</span>
<div style="height:3px;width:56px;background:${GOLD};margin-top:12px;border-radius:2px;"></div>
</td></tr>
<tr><td style="background:#FFFFFF;padding:28px;font-family:Arial,Helvetica,sans-serif;">
<h1 style="margin:0 0 16px;font-size:20px;color:${NAVY};">${esc(subject)}</h1>
${codeBox}${paragraphs}
</td></tr>
<tr><td style="background:#F6F8FC;border-radius:0 0 16px 16px;padding:16px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6B7A99;">
This is an automatic message from DataNexaPro. Please do not reply to it. We will never ask for your password or your code by phone or WhatsApp.<br>Returns are not guaranteed. Please read the risk notice on our website before investing.
</td></tr>
</table></td></tr></table></body></html>`;
}
