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
  db[request_id] = { ...policy, customer_phone: phone };
  save();
  res.redirect('/');
});
app.post('/pay/:policy_number', (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { p.status = 'ACTIVE'; p.mpesa_receipt = 'QK' + Math.floor(1000000 + Math.random() * 9000000); save(); }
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
  let cards = Object.values(db).map(p => `<div style="background:#fff;padding:15px;margin:10px;border-radius:10px"><b>${p.policy_number}</b><br>${p.customer.name} - ${p.customer.phone}<br>Product: ${p.product}<br>Status: <b style="color:${p.status==='ACTIVE'?'green':'orange'}">${p.status}</b>${p.mpesa_receipt ? '<br>Receipt: '+p.mpesa_receipt : ''}<br>${p.status!=='ACTIVE' ? `<form action="/pay/${p.policy_number}" method="POST" style="margin-top:8px"><button style="background:green;color:#fff;padding:8px 15px;border:none;border-radius:5px">💰 Simulate M-Pesa Pay</button></form>` : ''}</div>`).join('');
  res.send(`<html><body style="font-family:sans-serif;background:#f2f2f2;padding:15px"><h2>🛡️ SavaTech Kenya - Britam Core</h2><form action="/create-from-form" method="POST" style="background:#fff;padding:15px;border-radius:10px;margin-bottom:15px"><input name="name" placeholder="Full Name" required style="padding:10px;width:45%;margin-right:5px"><input name="phone" placeholder="Phone" required style="padding:10px;width:40%"><br><br><button type="submit" style="background:#007bff;color:#fff;padding:10px 20px;border:none;border-radius:5px">+ Create Policy</button></form><p>Total Policies: ${Object.keys(db).length}</p>${cards || '<p>No policies yet.</p>'}</body></html>`);
});
app.listen(3000, () => console.log('SavaTech Core running on 3000'));
