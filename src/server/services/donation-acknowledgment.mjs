import { getOne } from '../../../db.mjs';
import { can } from '../middleware/auth.mjs';
import { escapeHtml, fail, html } from '../utils/http.mjs';

function renderAcknowledgment(donation, settings) {
  const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(donation.amount / 100);
  const fields = [
    ['Acknowledgment ID', `JPF-ACK-${donation.id.toUpperCase()}`],
    ['Donor name', donation.name?.trim() || 'Anonymous donor'],
    ['Amount', amount],
    ['Offline transaction reference', donation.reference],
    ['Record created', donation.created_at?.slice(0, 10)]
  ];
  if (donation.payment_mode?.trim()) fields.push(['Recorded payment mode', donation.payment_mode]);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>Offline donation acknowledgment</title>
  <style>
    body { color: #24372d; font-family: system-ui, sans-serif; line-height: 1.5; }
    main { margin: 2rem auto; max-width: 42rem; padding: 1.5rem; border: 1px solid #bac8bf; border-radius: 10px; overflow-wrap: anywhere; }
    h1 { margin-top: 0; }
    dl { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
    dt, dd { margin: 0; padding: .6rem 0; border-bottom: 1px solid #dce3de; }
    dt { font-weight: 600; padding-right: 1rem; }
    @media print { main { margin: 0; padding: 0; border: 0; } }
  </style>
</head>
<body>
  <main>
    <h1>Offline donation acknowledgment</h1>
    <p>${escapeHtml(settings?.name || 'Jeevni Parivar Foundation')} acknowledges the recorded offline contribution below.</p>
    <dl>${fields.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>
    <p>For record keeping only. This acknowledgment is not an official tax receipt.</p>
  </main>
</body>
</html>`;
}

export async function sendDonationAcknowledgment(res, user, id) {
  if (!can(user, 'donations')) fail(403, 'You do not have permission for this module.');
  const donation = await getOne('donations', id);
  if (!donation || donation.deleted_at) fail(404, 'Record not found.');

  if (!['verified', 'completed'].includes(donation.status) || !donation.notes?.trim()) {
    fail(409, 'An acknowledgment requires a verified or completed donation with reconciliation notes.');
  }
  if (donation.currency !== 'INR' || !Number.isSafeInteger(donation.amount) || donation.amount <= 0 || !donation.reference?.trim()) {
    fail(409, 'Complete the donation amount and reference before opening an acknowledgment.');
  }

  return html(res, 200, renderAcknowledgment(donation, await getOne('settings', 'main')));
}
