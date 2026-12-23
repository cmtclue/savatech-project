const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
const SECRET = 'savatech-secret-123';
const BRITAM_URL = 'http://localhost:4000';
let db = {};
try { db = JSON.parse(fs.readFileSync('policies.json', 'utf8')); } catch(e) { db = {}; }
function save() { fs.writeFileSync('policies.json', JSON.stringify(db, null, 2)); }
function verifySignature(body, signature) {
  const expected = crypto.createHmac('sha256', SECRET).update(JSON.stringify(body)).digest('hex');
  return expected === signature;
}
app.post('/create-from-form', async (req, res) => {
  const { name, phone } = req.body;
  const request_id = 'REQ-' + Date.now();
  const r = await fetch(BRITAM_URL + '/policy/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request_id, customer: { name, phone }, product: 'Boda Shield' }) });
  const policy = await r.json();
  const expiry = new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0];
  db[request_id] = { ...policy, customer_phone: phone, expiry, claims: [] };
  save();
  res.redirect('/');
});
app.post('/pay/:policy_number', (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { p.status = 'ACTIVE'; p.mpesa_receipt = 'QK' + Math.floor(1000000 + Math.random() * 9000000); save(); }
  res.redirect('/');
});
app.post('/renew/:policy_number', (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { p.expiry = new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0]; p.status = 'ACTIVE'; p.mpesa_receipt = 'QK' + Math.floor(1000000 + Math.random() * 9000000); save(); }
  res.redirect('/');
});
app.post('/claim/:policy_number', (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) {
    if (!p.claims) p.claims = [];
    p.claims.push({ id: 'CLM-' + Date.now(), reason: req.body.reason, amount: req.body.amount, status: 'PENDING', date: new Date().toISOString().split('T')[0] });
    save();
  }
  res.redirect('/');
});
app.post('/claim/:policy_number/:claim_id/approve', (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { const c = p.claims.find(x => x.id === req.params.claim_id); if (c) c.status = 'APPROVED'; save(); }
  res.redirect('/');
});
app.post('/webhook/britam', (req, res) => {
  const sig = req.headers['x-savatech-signature'];
  if (!verifySignature(req.body, sig)) return res.status(401).json({ error: 'Invalid signature' });
  const { request_id, mpesa_receipt } = req.body;
  if (db[request_id]) { db[request_id].status = 'ACTIVE'; db[request_id].mpesa_receipt = mpesa_receipt; save(); }
  res.json({ ok: true });
});
app.get('/', (req, res) => {
  const all = Object.values(db);
  const active = all.filter(p => p.status === 'ACTIVE').length;
  const totalClaims = all.reduce((s,p) => s + (p.claims||[]).length, 0);
  const pendingClaims = all.reduce((s,p) => s + (p.claims||[]).filter(c=>c.status==='PENDING').length, 0);
  const today = new Date().toISOString().split('T')[0];
  const expiring = all.filter(p => p.expiry && p.expiry <= today).length;
  let cards = all.map(p => {
    const claimsHtml = (p.claims||[]).map(c => `<div style="background:#fff3cd;padding:8px;margin:5px 0;border-radius:5px;font-size:13px">Claim ${c.id} - ${c.reason} - KES ${c.amount} - <b>${c.status}</b> ${c.status==='PENDING' ? `<form action="/claim/${p.policy_number}/${c.id}/approve" method="POST" style="display:inline"><button style="background:green;color:#fff;border:none;padding:3px 8px;border-radius:3px">Approve</button></form>` : ''}</div>`).join('');
    return `<div style="background:#fff;padding:15px;margin:10px;border-radius:10px"><b>${p.policy_number}</b> - ${p.customer.name} - ${p.customer.phone}<br>Product: ${p.product} | Expiry: ${p.expiry || 'N/A'} ${p.expiry && p.expiry <= today ? '<b style="color:red">EXPIRED - RENEW!</b>' : ''}<br>Status: <b style="color:${p.status==='ACTIVE'?'green':'orange'}">${p.status}</b>${p.mpesa_receipt ? ' | Receipt: '+p.mpesa_receipt : ''}<br>${p.status!=='ACTIVE' ? `<form action="/pay/${p.policy_number}" method="POST" style="display:inline"><button style="background:green;color:#fff;padding:6px 12px;border:none;border-radius:5px;margin-top:5px">💰 Pay</button></form>` : ''} <form action="/renew/${p.policy_number}" method="POST" style="display:inline"><button style="background:#007bff;color:#fff;padding:6px 12px;border:none;border-radius:5px;margin-top:5px">🔁 Renew 30 Days</button></form><form action="/claim/${p.policy_number}" method="POST" style="margin-top:8px"><input name="reason" placeholder="Accident / Theft / Damage" required style="padding:6px;width:55%"><input name="amount" placeholder="Amount KES" required style="padding:6px;width:25%"><button style="background:orange;color:#fff;padding:6px 10px;border:none;border-radius:5px;margin-left:5px">+ Claim</button></form>${claimsHtml}</div>`;
  }).join('');
  res.send(`<html><body style="font-family:sans-serif;background:#f2f2f2;padding:15px"><h2>🛡️ SavaTech Kenya - Britam Core</h2><div style="display:flex;gap:10px"><div style="background:#fff;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${all.length}</h3>Total Policies</div><div style="background:#d4edda;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${active}</h3>Active</div><div style="background:#fff3cd;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${totalClaims}</h3>Claims (${pendingClaims} pending)</div><div style="background:#f8d7da;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${expiring}</h3>Expired</div></div><form action="/create-from-form" method="POST" style="background:#fff;padding:15px;border-radius:10px;margin:15px 0"><input name="name" placeholder="Full Name" required style="padding:10px;width:45%;margin-right:5px"><input name="phone" placeholder="Phone" required style="padding:10px;width:40%"><br><br><button type="submit" style="background:#007bff;color:#fff;padding:10px 20px;border:none;border-radius:5px">+ Create Policy</button></form>${cards || '<p>No policies yet.</p>'}</body></html>`);
});
app.listen(3000, () => console.log('SavaTech Core running on 3000'));
