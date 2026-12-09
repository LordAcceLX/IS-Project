// Sends email through Brevo's HTTPS API (free-tier hosts block normal SMTP ports).
// If BREVO_API_KEY is not set, the email is printed to the server log instead (handy for testing).
export async function sendMail({ to, subject, text }) {
  const key = process.env.BREVO_API_KEY;
  if (!key) { console.log(`[mail not configured]\nTo: ${to}\nSubject: ${subject}\n${text}\n`); return false; }
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Senior Connect', email: process.env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }),
  });
  if (!r.ok) throw new Error(`Mail failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return true;
}
