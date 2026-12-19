export function mailConfigured() {
  return (process.env.MAIL_PROVIDER === 'postmark' && !!process.env.POSTMARK_TOKEN) ||
    (process.env.MAIL_PROVIDER === 'sendgrid' && !!process.env.SENDGRID_API_KEY);
}
export async function sendMail({ to, subject, text }) {
  if (!mailConfigured()) return { sent: false, reason: 'Mail provider is not configured.' };
  const from = process.env.MAIL_FROM;
  if (!from) throw new Error('MAIL_FROM is required when email is enabled.');
  let endpoint, headers, body;
  if (process.env.MAIL_PROVIDER === 'postmark') {
    endpoint = 'https://api.postmarkapp.com/email';
    headers = { 'X-Postmark-Server-Token': process.env.POSTMARK_TOKEN };
    body = { From: from, To: to, Subject: subject, TextBody: text, MessageStream: 'outbound' };
  } else {
    endpoint = 'https://api.sendgrid.com/v3/mail/send';
    headers = { Authorization: `Bearer ${process.env.SENDGRID_API_KEY}` };
    body = { personalizations: [{ to: [{ email: to }] }], from: { email: from }, subject, content: [{ type: 'text/plain', value: text }] };
  }
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`Mail provider returned ${response.status}.`);
  return { sent: true };
}
