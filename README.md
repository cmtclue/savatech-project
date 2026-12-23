# 🛡️ SavaTech Kenya - Britam Core

Boda boda micro-insurance platform connecting riders to Britam via API.

Built on Android + Termux. Live demo: Create Policy -> M-Pesa Pay -> ACTIVE.

## What it does
- Create policy via web form (Name + Phone)
- Fake Britam issues policy number (BRT-1001...)
- Simulate M-Pesa payment -> Policy becomes ACTIVE with receipt (QK...)
- HMAC-signed webhooks from Britam (fake webhooks rejected)

## How to run
```bash
npm install express
# Terminal 1
node mock_britam.js
# Terminal 2
node savatech.js

