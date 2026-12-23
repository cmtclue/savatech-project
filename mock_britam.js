const express = require('express');
const app = express();
app.use(express.json());
let counter = 1001;
let policies = {};
app.post('/policy/issue', (req, res) => {
  const { request_id, customer, product } = req.body;
  if (policies[request_id]) return res.json(policies[request_id]);
  const policy = { policy_number: 'BRT-' + counter++, request_id, customer, product, status: 'PENDING_PAYMENT', created_at: new Date().toISOString() };
  policies[request_id] = policy;
  console.log('ISSUED:', policy.policy_number, customer.name);
  res.json(policy);
});
app.get('/', (req, res) => { res.send('Fake Britam running. Policies: ' + Object.keys(policies).length); });
app.listen(4000, () => console.log('Fake Britam running on 4000'));
