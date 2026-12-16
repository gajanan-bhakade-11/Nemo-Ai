const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const PORT = 4099;
const BASE = `http://127.0.0.1:${PORT}/api`;

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function req(method, endpoint, { token, body, formData } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !formData) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE}${endpoint}`, {
    method,
    headers,
    body: formData || (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function runTests() {
  // Clean test DB if any
  const dbFile = path.join(__dirname, '..', 'data', 'nemo.db');
  const backupPath = `${dbFile}.bak_test`;
  const hadDb = fs.existsSync(dbFile);
  if (hadDb) fs.copyFileSync(dbFile, backupPath);

  const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    let healthy = false;
    for (let i = 0; i < 20; i++) {
      try {
        const h = await req('GET', '/health');
        if (h.status === 200 && h.data.ok) {
          healthy = true;
          break;
        }
      } catch {}
      await sleep(250);
    }
    assert.equal(healthy, true, 'Server should start and respond to /health');

    // 1. Signup
    const email = `test_${Date.now()}@nemo.ai`;
    const signup = await req('POST', '/auth/signup', {
      body: { name: 'Maya Lin', email, password: 'password123' },
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    const token = signup.data.token;

    // 2. Voice onboarding parse
    const voice = await req('POST', '/onboarding/voice-parse', {
      token,
      body: {
        section: 'income',
        transcript: 'I earn 2800 biweekly from my salary',
      },
    });
    assert.equal(voice.status, 200);
    assert.equal(voice.data.parsed.income_amount, 2800);
    assert.equal(voice.data.parsed.pay_frequency, 'biweekly');

    // 3. Complete onboarding
    const onb = await req('PUT', '/onboarding', {
      token,
      body: {
        name: 'Maya Lin',
        age_range: '25-34',
        employment_status: 'Employed',
        occupation: 'Software Engineer',
        income_amount: 5000,
        income_period: 'monthly',
        pay_frequency: 'monthly',
        expense_estimates: {
          housing: 1500,
          groceries: 400,
          subscriptions: 45,
        },
        current_savings: 3000,
        existing_debt: 1200,
        monthly_debt_repayments: 150,
        goals: ['Build savings', 'Reduce debt'],
        challenges: ['Not having a clear financial plan'],
        completed_sections: ['personal', 'income', 'expenses', 'commitments', 'goals', 'challenges'],
        onboarding_completed: true,
      },
    });
    assert.equal(onb.status, 200);
    assert.equal(onb.data.snapshot.summary.totalMonthlyIncome, 5000);
    assert.equal(onb.data.snapshot.summary.incomeSourceType, 'ESTIMATE');

    // 4. Bank statement sample upload + PDF parse + confirm merge
    const upload = await req('POST', '/statements/upload', {
      token,
      body: { useSample: true },
    });
    assert.equal(upload.status, 201);
    assert.ok(upload.data.statement.items.length >= 10, 'Should extract transactions from generated PDF');
    assert.ok(upload.data.statement.summary.totalIncome > 0);
    assert.ok(upload.data.statement.summary.totalExpenses > 0);

    const confirm = await req('PUT', `/statements/${upload.data.statement.id}/confirm`, {
      token,
      body: { items: upload.data.statement.items },
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.data.snapshot.summary.incomeSourceType, 'ACTUAL');
    assert.equal(confirm.data.snapshot.summary.expenseSourceType, 'ACTUAL');

    // 5. Add expense + trigger budget alert
    await req('PUT', '/budgets', {
      token,
      body: { categoryBudgets: { shopping: 200 } },
    });
    const addExp = await req('POST', '/expenses', {
      token,
      body: { amount: 150, category: 'shopping', description: 'New Headphones' },
    });
    assert.equal(addExp.status, 201);
    assert.ok(addExp.data.alert, 'Should trigger spending alert when exceeding shopping budget');

    // 6. Goal creation + contribution + completion celebration
    const goalRes = await req('POST', '/goals', {
      token,
      body: { title: 'Laptop Upgrade', targetAmount: 1000, currentAmount: 800 },
    });
    assert.equal(goalRes.status, 201);
    const contrib = await req('POST', `/goals/${goalRes.data.id}/contribute`, {
      token,
      body: { amount: 250 },
    });
    assert.equal(contrib.status, 200);
    assert.equal(contrib.data.justCompleted, true);

    // 7. Nemo AI conversation & grounded reply
    const conv = await req('POST', '/conversations', { token, body: {} });
    assert.equal(conv.status, 201);
    const msg = await req('POST', `/conversations/${conv.data.conversation.id}/messages`, {
      token,
      body: { content: 'How much money do I have left this month?' },
    });
    assert.equal(msg.status, 200);
    assert.ok(msg.data.reply.content.includes('$'));
    assert.ok(['happy', 'curious', 'concerned', 'celebrating', 'thinking'].includes(msg.data.reply.expression));

    // 8. Demo login check
    const demo = await req('POST', '/auth/demo', { body: {} });
    assert.equal(demo.status, 200);
    assert.ok(demo.data.token);

    console.log('ALL BACKEND TESTS PASSED!');
  } finally {
    server.kill();
    await sleep(300);
    if (hadDb && fs.existsSync(backupPath)) {
      fs.copyFileSync(backupPath, dbFile);
      fs.unlinkSync(backupPath);
    } else if (!hadDb && fs.existsSync(dbFile)) {
      fs.unlinkSync(dbFile);
    }
  }
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
