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
let sessions = {};
function getUser(req) {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/sess=([^;]+)/);
  if (!m) return null;
  return sessions[m[1]] || null;
}
function requireLogin(req, res, next) {
  const u = getUser(req);
  if (!u) return res.redirect('/login');
  req.user = u;
  next();
}
app.get('/login', (req, res) => {
  res.send(`<html><body style="font-family:sans-serif;background:#f2f2f2;padding:20px;max-width:400px;margin:auto"><h2>🛡️ SavaTech Login</h2><div style="background:#fff;padding:20px;border-radius:10px"><form action="/login" method="POST"><label>Phone or Username</label><br><input name="phone" placeholder="0700... or admin" required style="padding:10px;width:100%;margin:8px 0"><label>PIN / Password</label><br><input name="pin" type="password" placeholder="Rider: last 4 of phone | Admin: savatech123" required style="padding:10px;width:100%;margin:8px 0"><button style="background:#007bff;color:#fff;padding:12px;width:100%;border:none;border-radius:5px">Login</button></form><p style="font-size:13px;color:#666">Rider: Phone = your phone, PIN = last 4 digits of phone.<br>Admin: Username = admin, Password = savatech123</p></div></body></html>`);
});
app.post('/login', (req, res) => {
  const { phone, pin } = req.body;
  let user = null;
  if (phone === 'admin' && pin === 'savatech123') user = { role: 'admin', name: 'Admin' };
  else {
    const p = Object.values(db).find(x => x.customer_phone === phone);
    if (p && pin === phone.slice(-4)) user = { role: 'rider', name: p.customer.name, phone };
  }
  if (!user) return res.send('❌ Wrong login. <a href="/login">Try again</a>');
  const token = crypto.randomBytes(16).toString('hex');
  sessions[token] = user;
  res.setHeader('Set-Cookie', 'sess=' + token + '; Path=/');
  res.redirect('/');
});
app.get('/logout', (req, res) => {
  const cookie = req.headers.cookie || '';
  const m = cookie.match(/sess=([^;]+)/);
  if (m) delete sessions[m[1]];
  res.setHeader('Set-Cookie', 'sess=; Path=/; Max-Age=0');
  res.redirect('/login');
});
app.post('/create-from-form', requireLogin, async (req, res) => {
  if (req.user.role !== 'admin') return res.send('Only Admin can create policies');
  const { name, phone } = req.body;
  const request_id = 'REQ-' + Date.now();
  const r = await fetch(BRITAM_URL + '/policy/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request_id, customer: { name, phone }, product: 'Boda Shield' }) });
  const policy = await r.json();
  const expiry = new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0];
  db[request_id] = { ...policy, customer_phone: phone, expiry, claims: [] };
  save();
  res.redirect('/');
});
app.post('/pay/:policy_number', requireLogin, (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { if (req.user.role==='rider' && p.customer_phone !== req.user.phone) return res.send('Not your policy'); p.status = 'ACTIVE'; p.mpesa_receipt = 'QK' + Math.floor(1000000 + Math.random() * 9000000); save(); }
  res.redirect('/');
});
app.post('/renew/:policy_number', requireLogin, (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { if (req.user.role==='rider' && p.customer_phone !== req.user.phone) return res.send('Not your policy'); p.expiry = new Date(Date.now() + 30*24*60*60*1000).toISOString().split('T')[0]; p.status = 'ACTIVE'; p.mpesa_receipt = 'QK' + Math.floor(1000000 + Math.random() * 9000000); save(); }
  res.redirect('/');
});
app.post('/claim/:policy_number', requireLogin, (req, res) => {
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { if (req.user.role==='rider' && p.customer_phone !== req.user.phone) return res.send('Not your policy'); if (!p.claims) p.claims = []; p.claims.push({ id: 'CLM-' + Date.now(), reason: req.body.reason, amount: req.body.amount, status: 'PENDING', date: new Date().toISOString().split('T')[0] }); save(); }
  res.redirect('/');
});
app.post('/claim/:policy_number/:claim_id/approve', requireLogin, (req, res) => {
  if (req.user.role !== 'admin') return res.send('Only Admin can approve');
  const p = Object.values(db).find(x => x.policy_number === req.params.policy_number);
  if (p) { const c = (p.claims||[]).find(x => x.id === req.params.claim_id); if (c) c.status = 'APPROVED'; save(); }
  res.redirect('/');
});
app.get('/', requireLogin, (req, res) => {
  const isAdmin = req.user.role === 'admin';
  let all = Object.values(db);
  if (!isAdmin) all = all.filter(p => p.customer_phone === req.user.phone);
  const active = all.filter(p => p.status === 'ACTIVE').length;
  const totalClaims = all.reduce((s,p) => s + (p.claims||[]).length, 0);
  const pendingClaims = all.reduce((s,p) => s + (p.claims||[]).filter(c=>c.status==='PENDING').length, 0);
  const today = new Date().toISOString().split('T')[0];
  const expiring = all.filter(p => p.expiry && p.expiry <= today).length;
  const dash = isAdmin ? `<div style="display:flex;gap:10px"><div style="background:#fff;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${all.length}</h3>Total</div><div style="background:#d4edda;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${active}</h3>Active</div><div style="background:#fff3cd;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${totalClaims}</h3>Claims (${pendingClaims} pending)</div><div style="background:#f8d7da;padding:15px;border-radius:10px;flex:1;text-align:center"><h3>${expiring}</h3>Expired</div></div>` : `<p>Welcome <b>${req.user.name}</b> - You have ${all.length} policy(ies)</p>`;
  let cards = all.map(p => {
    const claimsHtml = (p.claims||[]).map(c => `<div style="background:#fff3cd;padding:8px;margin:5px 0;border-radius:5px;font-size:13px">Claim ${c.id} - ${c.reason} - KES ${c.amount} - <b>${c.status}</b> ${c.status==='PENDING' && isAdmin ? `<form action="/claim/${p.policy_number}/${c.id}/approve" method="POST" style="display:inline"><button style="background:green;color:#fff;border:none;padding:3px 8px;border-radius:3px">Approve</button></form>` : ''}</div>`).join('');
    return `<div style="background:#fff;padding:15px;margin:10px;border-radius:10px"><b>${p.policy_number}</b> - ${p.customer.name} - ${p.customer.phone}<br>Expiry: ${p.expiry || 'N/A'}<br>Status: <b>${p.status}</b>${p.mpesa_receipt ? ' | Receipt: '+p.mpesa_receipt : ''}<br>${p.status!=='ACTIVE' ? `<form action="/pay/${p.policy_number}" method="POST" style="display:inline"><button style="background:green;color:#fff;padding:6px 12px;border:none;border-radius:5px;margin-top:5px">💰 Pay</button></form>` : ''} <form action="/renew/${p.policy_number}" method="POST" style="display:inline"><button style="background:#007bff;color:#fff;padding:6px 12px;border:none;border-radius:5px;margin-top:5px">🔁 Renew</button></form><form action="/claim/${p.policy_number}" method="POST" style="margin-top:8px"><input name="reason" placeholder="Accident / Theft" required style="padding:6px;width:55%"><input name="amount" placeholder="Amount" required style="padding:6px;width:25%"><button style="background:orange;color:#fff;padding:6px 10px;border:none;border-radius:5px">+ Claim</button></form>${claimsHtml}</div>`;
  }).join('');
  const createForm = isAdmin ? `<form action="/create-from-form" method="POST" style="background:#fff;padding:15px;border-radius:10px;margin:15px 0"><input name="name" placeholder="Full Name" required style="padding:10px;width:45%"><input name="phone" placeholder="Phone" required style="padding:10px;width:40%"><br><br><button style="background:#007bff;color:#fff;padding:10px 20px;border:none;border-radius:5px">+ Create Policy</button></form>` : '';
  res.send(`<html><body style="font-family:sans-serif;background:#f2f2f2;padding:15px"><div style="display:flex;justify-content:space-between"><h2>🛡️ SavaTech - ${isAdmin ? 'Admin' : 'Rider'}: ${req.user.name}</h2><a href="/logout">Logout</a></div>${dash}${createForm}${cards || '<p>No policies yet.</p>'}</body></html>`);
});
app.listen(3000, () => console.log('SavaTech Core running on 3000'));
