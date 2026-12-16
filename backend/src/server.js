require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

const { db, EXPENSE_CATEGORIES, parseJsonSafe } = require('./db');
const { hashPassword, verifyPassword, signToken, authMiddleware } = require('./auth');
const { normalizeMonthlyAmount, getFinancialSnapshot, CATEGORY_LABELS } = require('./financeMath');
const { parseBankStatementPdf, summarizeExtractedItems, generateSampleStatementPdfBuffer } = require('./statementParser');
const { generateNemoResponse } = require('./nemoBrain');

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

function createNotification(userId, { type, title, body, targetScreen = 'Dashboard' }) {
  const id = uuidv4();
  db.prepare(
    'INSERT INTO notifications (id, user_id, type, title, body, target_screen) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, userId, type, title, body, targetScreen);
  return id;
}

function checkSpendingAlerts(userId, category) {
  const prefs = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(userId);
  if (prefs && !prefs.spending_alerts) return null;

  const snap = getFinancialSnapshot(userId);
  const catRow = snap.categoryBreakdown.find((c) => c.category === category);
  if (!catRow || !catRow.budgetLimit) return null;

  const ratio = catRow.amount / catRow.budgetLimit;
  if (ratio >= 1) {
    const title = `${catRow.label} budget exceeded`;
    const body = `You've spent $${catRow.amount.toLocaleString()} of your $${catRow.budgetLimit.toLocaleString()} ${catRow.label} budget this month.`;
    createNotification(userId, { type: 'spending_alert', title, body, targetScreen: 'BudgetGoals' });
    return { title, body, level: 'exceeded' };
  }
  if (ratio >= 0.85) {
    const title = `Approaching ${catRow.label} budget`;
    const body = `You've used ${Math.round(ratio * 100)}% ($${catRow.amount.toLocaleString()} / $${catRow.budgetLimit.toLocaleString()}) of your ${catRow.label} budget.`;
    createNotification(userId, { type: 'spending_alert', title, body, targetScreen: 'BudgetGoals' });
    return { title, body, level: 'warning' };
  }
  return null;
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'nemo-ai-backend', timestamp: new Date().toISOString() });
});

// ==================== AUTH ====================
app.post('/api/auth/signup', (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const userId = uuidv4();
    const cleanName = String(name).trim();
    db.prepare('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)').run(
      userId,
      cleanName,
      normalizedEmail,
      hashPassword(password)
    );
    db.prepare('INSERT INTO financial_profiles (user_id, name) VALUES (?, ?)').run(userId, cleanName);
    db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(userId);

    createNotification(userId, {
      type: 'welcome',
      title: `Welcome to Nemo, ${cleanName.split(' ')[0]}!`,
      body: 'Complete your financial onboarding or upload a bank statement so Nemo can personalize your dashboard.',
      targetScreen: 'Onboarding',
    });

    const user = { id: userId, name: cleanName, email: normalizedEmail };
    const token = signToken(user);
    return res.status(201).json({ token, user, onboardingCompleted: false });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const profile = db.prepare('SELECT onboarding_completed FROM financial_profiles WHERE user_id = ?').get(row.id);
    const user = { id: row.id, name: row.name, email: row.email };
    const token = signToken(user);
    return res.json({
      token,
      user,
      onboardingCompleted: Boolean(profile?.onboarding_completed),
    });
  } catch {
    return res.status(500).json({ error: 'Failed to log in.' });
  }
});

// One-tap demo account for evaluators/walkthroughs
app.post('/api/auth/demo', (req, res) => {
  try {
    const demoEmail = 'alex.demo@nemo.ai';
    let row = db.prepare('SELECT * FROM users WHERE email = ?').get(demoEmail);
    if (!row) {
      const userId = uuidv4();
      db.prepare('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)').run(
        userId,
        'Alex Rivera',
        demoEmail,
        hashPassword('nemo123456')
      );

      const estimates = {
        housing: 1450,
        groceries: 420,
        transportation: 165,
        utilities: 175,
        shopping: 240,
        entertainment: 140,
        subscriptions: 68,
        healthcare: 55,
        other: 85,
      };

      db.prepare(
        `INSERT INTO financial_profiles (
          user_id, name, age_range, employment_status, occupation,
          income_amount, income_period, primary_income_source, additional_income_sources,
          pay_frequency, monthly_income_estimate, expense_estimates,
          current_savings, existing_debt, monthly_debt_repayments, other_commitments,
          goals, challenges, completed_sections, onboarding_completed, onboarding_mode,
          statement_uploaded, monthly_budget_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        userId,
        'Alex Rivera',
        '25-34',
        'Employed',
        'Product Designer',
        2600,
        'monthly',
        'Primary Salary',
        JSON.stringify(['Freelance Design']),
        'biweekly',
        5633,
        JSON.stringify(estimates),
        4800,
        3200,
        220,
        0,
        JSON.stringify(['Build savings', 'Reduce unnecessary spending', 'Save for a major purchase']),
        JSON.stringify(['Spending more than planned', 'Not knowing how to allocate a paycheck']),
        JSON.stringify(['personal', 'income', 'expenses', 'commitments', 'goals', 'challenges']),
        1,
        'manual',
        0,
        3800
      );

      const ym = new Date().toISOString().slice(0, 7);
      db.prepare(
        'INSERT INTO incomes (id, user_id, amount, source, frequency, date, notes, is_actual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(uuidv4(), userId, 2600, 'Gusto Payroll Direct Deposit', 'monthly', `${ym}-01`, 'Paycheck #1', 1);
      db.prepare(
        'INSERT INTO incomes (id, user_id, amount, source, frequency, date, notes, is_actual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(uuidv4(), userId, 2600, 'Gusto Payroll Direct Deposit', 'monthly', `${ym}-15`, 'Paycheck #2', 1);
      db.prepare(
        'INSERT INTO incomes (id, user_id, amount, source, frequency, date, notes, is_actual) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(uuidv4(), userId, 450, 'Freelance Design Payout', 'monthly', `${ym}-16`, 'Side project', 1);

      const demoExpenses = [
        [1450, 'housing', 'Avalon Apartments Monthly Rent', `${ym}-02`, 1],
        [142.65, 'groceries', 'Whole Foods Market', `${ym}-05`, 0],
        [118.4, 'groceries', "Trader Joe's Grocery", `${ym}-12`, 0],
        [109.15, 'groceries', "Trader Joe's Weekly Run", `${ym}-20`, 0],
        [94.2, 'utilities', 'ConEd Electric Utility', `${ym}-05`, 1],
        [78.0, 'utilities', 'Verizon Wireless & Fiber', `${ym}-06`, 1],
        [15.99, 'subscriptions', 'Netflix Premium', `${ym}-08`, 1],
        [11.99, 'subscriptions', 'Spotify Duo', `${ym}-09`, 1],
        [24.99, 'subscriptions', 'Planet Fitness Membership', `${ym}-10`, 1],
        [14.99, 'subscriptions', 'iCloud+ & Notion', `${ym}-14`, 1],
        [46.8, 'transportation', 'Shell Gas Station', `${ym}-11`, 0],
        [28.5, 'transportation', 'Uber City Transit', `${ym}-13`, 0],
        [164.9, 'shopping', 'Amazon & Home Essentials', `${ym}-17`, 0],
        [82.3, 'shopping', 'Target Retail', `${ym}-22`, 0],
        [64.0, 'entertainment', 'AMC Cinemas & Dinner', `${ym}-18`, 0],
        [38.5, 'healthcare', 'CVS Pharmacy', `${ym}-19`, 0],
      ];
      const insertExp = db.prepare(
        'INSERT INTO expenses (id, user_id, amount, category, description, date, is_actual, is_recurring) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
      );
      for (const [amt, cat, desc, dt, rec] of demoExpenses) {
        insertExp.run(uuidv4(), userId, amt, cat, desc, dt, rec);
      }

      const demoBudgets = [
        ['housing', 1450],
        ['groceries', 450],
        ['transportation', 150],
        ['utilities', 200],
        ['shopping', 220],
        ['entertainment', 150],
        ['subscriptions', 70],
        ['healthcare', 80],
        ['other', 100],
      ];
      const insertBudget = db.prepare(
        'INSERT INTO category_budgets (id, user_id, category, monthly_limit) VALUES (?, ?, ?, ?)'
      );
      for (const [cat, lim] of demoBudgets) {
        insertBudget.run(uuidv4(), userId, cat, lim);
      }

      db.prepare(
        'INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, target_date, icon, color) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(uuidv4(), userId, 'Emergency Fund (3 Months)', 10000, 4800, '2027-08-01', 'shield-check', '#00C9B7');
      db.prepare(
        'INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, target_date, icon, color) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(uuidv4(), userId, 'Japan Trip Fund', 3500, 1450, '2027-04-15', 'airplane', '#B69CFF');

      db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(userId);
      createNotification(userId, {
        type: 'spending_alert',
        title: 'Shopping budget exceeded',
        body: "You've spent $247 of your $220 Shopping budget this month.",
        targetScreen: 'BudgetGoals',
      });
      createNotification(userId, {
        type: 'goal_reminder',
        title: 'Emergency Fund is 48% funded!',
        body: 'Adding $500 this month brings you past the halfway milestone.',
        targetScreen: 'BudgetGoals',
      });

      const convId = uuidv4();
      db.prepare('INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)').run(
        convId,
        userId,
        'Monthly Check-in with Nemo'
      );
      db.prepare(
        'INSERT INTO messages (id, conversation_id, user_id, role, content, expression, suggestions) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(
        uuidv4(),
        convId,
        userId,
        'assistant',
        "Hey Alex! You have $5,650 in recorded income and $2,425 in expenses so far this month, leaving $3,225 available. Want to see how much you can comfortably save from your paycheck?",
        'happy',
        JSON.stringify([
          'How much should I save from my paycheck?',
          'Where am I spending most of my money?',
          'How much am I spending on subscriptions?',
        ])
      );

      row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    }

    const user = { id: row.id, name: row.name, email: row.email };
    const token = signToken(user);
    return res.json({ token, user, onboardingCompleted: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load demo account.' });
  }
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?').get(req.user.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const profile = db.prepare('SELECT onboarding_completed FROM financial_profiles WHERE user_id = ?').get(user.id);
  return res.json({ user, onboardingCompleted: Boolean(profile?.onboarding_completed) });
});

app.put('/api/auth/profile', authMiddleware, (req, res) => {
  const { name, email } = req.body || {};
  if (!name || !email) return res.status(400).json({ error: 'Name and email are required.' });
  const normalizedEmail = String(email).trim().toLowerCase();
  const conflict = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
    .get(normalizedEmail, req.user.userId);
  if (conflict) return res.status(409).json({ error: 'Email already in use.' });

  db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(String(name).trim(), normalizedEmail, req.user.userId);
  db.prepare('UPDATE financial_profiles SET name = ?, updated_at = datetime(\'now\') WHERE user_id = ?').run(
    String(name).trim(),
    req.user.userId
  );
  const updated = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.user.userId);
  return res.json({ user: updated });
});

app.delete('/api/auth/account', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user.userId);
  return res.json({ ok: true });
});

// ==================== ONBOARDING ====================
app.get('/api/onboarding', authMiddleware, (req, res) => {
  const snap = getFinancialSnapshot(req.user.userId);
  return res.json({ profile: snap.profile });
});

app.put('/api/onboarding', authMiddleware, (req, res) => {
  try {
    const userId = req.user.userId;
    const body = req.body || {};
    const existing = db.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').get(userId);
    if (!existing) {
      db.prepare('INSERT INTO financial_profiles (user_id, name) VALUES (?, ?)').run(userId, req.user.name || '');
    }
    const current = db.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').get(userId);

    const incomeAmount = body.income_amount !== undefined ? Number(body.income_amount) || 0 : current.income_amount;
    const incomePeriod = body.income_period || current.income_period || 'monthly';
    const payFrequency = body.pay_frequency || current.pay_frequency || 'monthly';
    const effectiveFrequency = incomePeriod === 'annual' ? 'annual' : payFrequency;
    const monthlyIncomeEstimate =
      body.monthly_income_estimate !== undefined
        ? Number(body.monthly_income_estimate) || 0
        : normalizeMonthlyAmount(incomeAmount, effectiveFrequency);

    const mergedEstimates = {
      ...parseJsonSafe(current.expense_estimates, {}),
      ...(body.expense_estimates || {}),
    };

    const nextCompleted =
      body.onboarding_completed !== undefined
        ? body.onboarding_completed
          ? 1
          : 0
        : current.onboarding_completed;

    const totalEstExp = Object.values(mergedEstimates).reduce((s, v) => s + (Number(v) || 0), 0);
    const defaultBudget =
      Number(body.monthly_budget_total) ||
      Number(current.monthly_budget_total) ||
      (totalEstExp > 0 ? Math.round(totalEstExp * 1.1) : Math.round(monthlyIncomeEstimate * 0.8));

    db.prepare(
      `UPDATE financial_profiles SET
        name = ?,
        age_range = ?,
        employment_status = ?,
        occupation = ?,
        income_amount = ?,
        income_period = ?,
        primary_income_source = ?,
        additional_income_sources = ?,
        pay_frequency = ?,
        monthly_income_estimate = ?,
        expense_estimates = ?,
        current_savings = ?,
        existing_debt = ?,
        monthly_debt_repayments = ?,
        other_commitments = ?,
        goals = ?,
        challenges = ?,
        completed_sections = ?,
        onboarding_completed = ?,
        onboarding_mode = ?,
        monthly_budget_total = ?,
        updated_at = datetime('now')
      WHERE user_id = ?`
    ).run(
      body.name !== undefined ? body.name : current.name,
      body.age_range !== undefined ? body.age_range : current.age_range,
      body.employment_status !== undefined ? body.employment_status : current.employment_status,
      body.occupation !== undefined ? body.occupation : current.occupation,
      incomeAmount,
      incomePeriod,
      body.primary_income_source !== undefined ? body.primary_income_source : current.primary_income_source,
      JSON.stringify(body.additional_income_sources ?? parseJsonSafe(current.additional_income_sources, [])),
      payFrequency,
      monthlyIncomeEstimate,
      JSON.stringify(mergedEstimates),
      body.current_savings !== undefined ? Number(body.current_savings) || 0 : current.current_savings,
      body.existing_debt !== undefined ? Number(body.existing_debt) || 0 : current.existing_debt,
      body.monthly_debt_repayments !== undefined
        ? Number(body.monthly_debt_repayments) || 0
        : current.monthly_debt_repayments,
      body.other_commitments !== undefined ? Number(body.other_commitments) || 0 : current.other_commitments,
      JSON.stringify(body.goals ?? parseJsonSafe(current.goals, [])),
      JSON.stringify(body.challenges ?? parseJsonSafe(current.challenges, [])),
      JSON.stringify(body.completed_sections ?? parseJsonSafe(current.completed_sections, [])),
      nextCompleted,
      body.onboarding_mode || current.onboarding_mode || 'manual',
      defaultBudget,
      userId
    );

    if (body.name) {
      db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(body.name).trim(), userId);
    }

    // Seed category budgets from estimates if user has none yet and completed onboarding
    if (nextCompleted === 1) {
      const existingBudgets = db.prepare('SELECT COUNT(*) as c FROM category_budgets WHERE user_id = ?').get(userId);
      if (existingBudgets.c === 0) {
        const ins = db.prepare(
          'INSERT OR IGNORE INTO category_budgets (id, user_id, category, monthly_limit) VALUES (?, ?, ?, ?)'
        );
        for (const cat of EXPENSE_CATEGORIES) {
          const val = Number(mergedEstimates[cat] || 0);
          if (val > 0) ins.run(uuidv4(), userId, cat, Math.round(val));
        }
      }

      const existingGoals = db.prepare('SELECT COUNT(*) as c FROM savings_goals WHERE user_id = ?').get(userId);
      const selectedGoals = body.goals ?? parseJsonSafe(current.goals, []);
      if (existingGoals.c === 0 && selectedGoals.length > 0) {
        const goalTitle = selectedGoals[0];
        const target = Math.max(1000, Math.round((monthlyIncomeEstimate || 3000) * 2));
        const curSaved = Number(body.current_savings ?? current.current_savings ?? 0);
        db.prepare(
          'INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, icon, color) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(uuidv4(), userId, goalTitle, target, Math.min(curSaved, target), 'sparkles', '#00C9B7');
      }
    }

    const snap = getFinancialSnapshot(userId);
    return res.json({ profile: snap.profile, snapshot: snap });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to save onboarding data.' });
  }
});

// Voice Onboarding intelligent transcript parser
app.post('/api/onboarding/voice-parse', authMiddleware, (req, res) => {
  const { transcript, section } = req.body || {};
  const text = String(transcript || '').trim();
  if (!text) {
    return res.status(400).json({ error: 'Please speak or enter a voice transcript.' });
  }
  const lower = text.toLowerCase();
  const parsed = {};

  // Personal
  if (section === 'personal' || !section) {
    const nameMatch = text.match(/(?:my name is|i am|i'm)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
    if (nameMatch && !/employed|student|looking|self|years|\d/.test(nameMatch[1].toLowerCase())) {
      parsed.name = nameMatch[1].trim();
    }
    const ageMatch = lower.match(/\b(\d{2})\s*(?:years old|yo)?\b/);
    if (ageMatch) {
      const age = Number(ageMatch[1]);
      if (age >= 18 && age <= 24) parsed.age_range = '18-24';
      else if (age >= 25 && age <= 34) parsed.age_range = '25-34';
      else if (age >= 35 && age <= 44) parsed.age_range = '35-44';
      else if (age >= 45 && age <= 54) parsed.age_range = '45-54';
      else if (age >= 55) parsed.age_range = '55+';
    }
    if (/self[- ]?employed|freelanc/i.test(lower)) parsed.employment_status = 'Self-employed';
    else if (/student/i.test(lower)) parsed.employment_status = 'Student';
    else if (/between|unemployed|looking/i.test(lower)) parsed.employment_status = 'Between roles';
    else if (/employed|work|engineer|designer|manager|nurse|teacher|developer/i.test(lower)) {
      parsed.employment_status = 'Employed';
    }
    const occMatch = text.match(/(?:work as an?|i'm an?|i am an?|occupation is)\s+([a-zA-Z\s]{3,32})/i);
    if (occMatch) parsed.occupation = occMatch[1].replace(/\b(making|earning|and|with)\b.*$/i, '').trim();
  }

  // Income
  if (section === 'income' || !section) {
    const amtMatch = lower.match(/\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k)?/);
    if (amtMatch) {
      let val = Number(amtMatch[1].replace(/,/g, ''));
      if (amtMatch[2] === 'k') val *= 1000;
      if (val > 0) parsed.income_amount = val;
    }
    if (/annual|year|per year/i.test(lower)) {
      parsed.income_period = 'annual';
      parsed.pay_frequency = 'annual';
    } else if (/bi[- ]?weekly|every two weeks/i.test(lower)) {
      parsed.income_period = 'monthly';
      parsed.pay_frequency = 'biweekly';
    } else if (/weekly|every week/i.test(lower)) {
      parsed.income_period = 'monthly';
      parsed.pay_frequency = 'weekly';
    } else if (/twice a month|semi[- ]?monthly/i.test(lower)) {
      parsed.income_period = 'monthly';
      parsed.pay_frequency = 'semimonthly';
    } else if (/month/i.test(lower)) {
      parsed.income_period = 'monthly';
      parsed.pay_frequency = 'monthly';
    }
    if (/salary|job|paycheck/i.test(lower)) parsed.primary_income_source = 'Salary';
    else if (/freelance|consulting/i.test(lower)) parsed.primary_income_source = 'Freelance';
    else if (/business/i.test(lower)) parsed.primary_income_source = 'Business';
  }

  // Expenses
  if (section === 'expenses' || !section) {
    const expenseMap = {};
    const patterns = {
      housing: /(?:rent|housing|mortgage)\s*(?:is|of|:)?\s*\$?([\d,]+)/i,
      groceries: /(?:groceries|food)\s*(?:is|are|of|:)?\s*\$?([\d,]+)/i,
      transportation: /(?:transport(?:ation)?|gas|uber|transit|car)\s*(?:is|of|:)?\s*\$?([\d,]+)/i,
      utilities: /(?:utilities|bills|electric|internet)\s*(?:is|are|of|:)?\s*\$?([\d,]+)/i,
      shopping: /(?:shopping|clothes)\s*(?:is|of|:)?\s*\$?([\d,]+)/i,
      entertainment: /(?:entertainment|dining|fun|movies)\s*(?:is|of|:)?\s*\$?([\d,]+)/i,
      subscriptions: /(?:subscriptions?|streaming|netflix)\s*(?:is|are|of|:)?\s*\$?([\d,]+)/i,
      healthcare: /(?:health(?:care)?|medical|pharmacy)\s*(?:is|of|:)?\s*\$?([\d,]+)/i,
      other: /(?:other)\s*(?:is|of|:)?\s*\$?([\d,]+)/i,
    };
    for (const [cat, rx] of Object.entries(patterns)) {
      const m = lower.match(rx);
      if (m) expenseMap[cat] = Number(m[1].replace(/,/g, ''));
    }
    if (Object.keys(expenseMap).length > 0) parsed.expense_estimates = expenseMap;
  }

  // Commitments
  if (section === 'commitments' || !section) {
    const savM = lower.match(/(?:savings?|saved)\s*(?:is|of|:)?\s*\$?([\d,]+)/i);
    if (savM) parsed.current_savings = Number(savM[1].replace(/,/g, ''));
    const debtM = lower.match(/(?:existing debt|debt)\s*(?:is|of|:)?\s*\$?([\d,]+)/i);
    if (debtM) parsed.existing_debt = Number(debtM[1].replace(/,/g, ''));
    const repayM = lower.match(/(?:repayment|pay.*debt|debt payment)\s*(?:is|of|:)?\s*\$?([\d,]+)/i);
    if (repayM) parsed.monthly_debt_repayments = Number(repayM[1].replace(/,/g, ''));
  }

  // Goals & Challenges
  if (section === 'goals' || !section) {
    const goals = [];
    if (/build savings|save money|emergency/i.test(lower)) goals.push('Build savings');
    if (/unnecessary|cut spending|reduce.*spending/i.test(lower)) goals.push('Reduce unnecessary spending');
    if (/manage.*expense|budget/i.test(lower)) goals.push('Manage monthly expenses');
    if (/debt/i.test(lower)) goals.push('Reduce debt');
    if (/major purchase|house|car|trip|vacation/i.test(lower)) goals.push('Save for a major purchase');
    if (/wellness|overall/i.test(lower)) goals.push('Improve overall financial wellness');
    if (goals.length > 0) parsed.goals = goals;
  }

  if (section === 'challenges' || !section) {
    const challenges = [];
    if (/difficulty saving|hard to save/i.test(lower)) challenges.push('Difficulty saving money');
    if (/more than planned|overspend/i.test(lower)) challenges.push('Spending more than planned');
    if (/allocate|paycheck/i.test(lower)) challenges.push('Not knowing how to allocate a paycheck');
    if (/managing expenses|track/i.test(lower)) challenges.push('Difficulty managing expenses');
    if (/plan/i.test(lower)) challenges.push('Not having a clear financial plan');
    if (challenges.length > 0) parsed.challenges = challenges;
  }

  return res.json({
    transcript: text,
    parsed,
    matchedFields: Object.keys(parsed),
    nemoFeedback:
      Object.keys(parsed).length > 0
        ? `Got it! I filled in ${Object.keys(parsed).length} field(s) from what you shared.`
        : "I heard you, but didn't catch specific numbers or options. Try saying something like 'I'm 28, employed as a designer' or tap an option below.",
  });
});

// ==================== BANK STATEMENTS ====================
app.get('/api/statements/sample-pdf', async (req, res) => {
  try {
    const buffer = await generateSampleStatementPdfBuffer(req.query.name || 'Alex Rivera');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="horizon-bank-statement-sample.pdf"');
    return res.send(buffer);
  } catch {
    return res.status(500).json({ error: 'Could not generate sample PDF.' });
  }
});

app.post('/api/statements/upload', authMiddleware, upload.single('statement'), async (req, res) => {
  const userId = req.user.userId;
  const statementId = uuidv4();
  try {
    let buffer;
    let filename;
    let fileSize;

    if (req.body?.useSample === 'true' || req.body?.useSample === true) {
      const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
      buffer = await generateSampleStatementPdfBuffer(user?.name || 'Alex Rivera');
      filename = 'horizon-bank-statement-sample.pdf';
      fileSize = buffer.length;
    } else if (req.file) {
      buffer = req.file.buffer;
      filename = req.file.originalname || 'bank-statement.pdf';
      fileSize = req.file.size || buffer.length;
    } else {
      return res.status(400).json({ error: 'Please select a PDF bank statement file to upload.' });
    }

    db.prepare(
      'INSERT INTO bank_statements (id, user_id, filename, file_size, status) VALUES (?, ?, ?, ?, ?)'
    ).run(statementId, userId, filename, fileSize, 'processing');

    const result = await parseBankStatementPdf(buffer, filename);

    db.prepare(
      'UPDATE bank_statements SET status = ?, page_count = ?, raw_summary = ?, extracted_items = ? WHERE id = ?'
    ).run('parsed', result.pageCount, JSON.stringify(result.summary), JSON.stringify(result.items), statementId);

    return res.status(201).json({
      statement: {
        id: statementId,
        filename,
        fileSize,
        pageCount: result.pageCount,
        status: 'parsed',
        summary: result.summary,
        items: result.items,
      },
    });
  } catch (err) {
    db.prepare('UPDATE bank_statements SET status = ?, error_message = ? WHERE id = ?').run(
      'error',
      err.message || 'Statement parsing failed.',
      statementId
    );
    return res.status(422).json({
      error: err.message || 'Unable to process this PDF bank statement.',
      code: err.code || 'PARSE_ERROR',
    });
  }
});

app.put('/api/statements/:id/confirm', authMiddleware, (req, res) => {
  const userId = req.user.userId;
  const statementId = req.params.id;
  const stmtRow = db
    .prepare('SELECT * FROM bank_statements WHERE id = ? AND user_id = ?')
    .get(statementId, userId);

  if (!stmtRow) {
    return res.status(404).json({ error: 'Bank statement not found.' });
  }

  const items = Array.isArray(req.body?.items)
    ? req.body.items
    : parseJsonSafe(stmtRow.extracted_items, []);

  // Remove any previously merged items from this same statement idempotently
  db.prepare('DELETE FROM incomes WHERE user_id = ? AND statement_id = ?').run(userId, statementId);
  db.prepare('DELETE FROM expenses WHERE user_id = ? AND statement_id = ?').run(userId, statementId);

  const insertIncome = db.prepare(
    'INSERT INTO incomes (id, user_id, amount, source, frequency, date, notes, is_actual, statement_id) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)'
  );
  const insertExpense = db.prepare(
    'INSERT INTO expenses (id, user_id, amount, category, description, date, is_actual, is_recurring, statement_id) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)'
  );

  const included = items.filter((i) => i.included !== false && Number(i.amount) > 0);
  for (const item of included) {
    if (item.type === 'income') {
      insertIncome.run(
        uuidv4(),
        userId,
        Number(item.amount),
        item.description || 'Bank Deposit',
        'monthly',
        item.date || new Date().toISOString().slice(0, 10),
        `Extracted from ${stmtRow.filename}`,
        statementId
      );
    } else {
      const cat = EXPENSE_CATEGORIES.includes(item.category) ? item.category : 'other';
      insertExpense.run(
        uuidv4(),
        userId,
        Number(item.amount),
        cat,
        item.description || 'Bank Transaction',
        item.date || new Date().toISOString().slice(0, 10),
        item.isRecurring ? 1 : 0,
        statementId
      );
    }
  }

  const finalSummary = summarizeExtractedItems(included);
  db.prepare(
    'UPDATE bank_statements SET status = ?, raw_summary = ?, extracted_items = ? WHERE id = ?'
  ).run('merged', JSON.stringify(finalSummary), JSON.stringify(items), statementId);

  db.prepare("UPDATE financial_profiles SET statement_uploaded = 1, updated_at = datetime('now') WHERE user_id = ?").run(
    userId
  );

  createNotification(userId, {
    type: 'monthly_summary',
    title: 'Bank statement imported!',
    body: `Nemo imported ${finalSummary.transactionCount} transactions ($${finalSummary.totalIncome.toLocaleString()} income, $${finalSummary.totalExpenses.toLocaleString()} expenses).`,
    targetScreen: 'Dashboard',
  });

  const snapshot = getFinancialSnapshot(userId);
  return res.json({ summary: finalSummary, snapshot });
});

// ==================== DASHBOARD ====================
app.get('/api/dashboard', authMiddleware, (req, res) => {
  const snapshot = getFinancialSnapshot(req.user.userId, req.query.month);
  const unreadRow = db
    .prepare('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND read = 0')
    .get(req.user.userId);
  return res.json({ ...snapshot, unreadNotifications: unreadRow?.count || 0 });
});

// ==================== INCOMES ====================
app.get('/api/incomes', authMiddleware, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM incomes WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(req.user.userId);
  return res.json({ incomes: rows });
});

app.post('/api/incomes', authMiddleware, (req, res) => {
  const { amount, source, frequency = 'monthly', date, notes = '' } = req.body || {};
  const val = Number(amount);
  if (!Number.isFinite(val) || val <= 0 || !source) {
    return res.status(400).json({ error: 'Valid positive amount and income source are required.' });
  }
  const id = uuidv4();
  const txDate = date || new Date().toISOString().slice(0, 10);
  db.prepare(
    'INSERT INTO incomes (id, user_id, amount, source, frequency, date, notes, is_actual) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
  ).run(id, req.user.userId, val, String(source).trim(), frequency, txDate, notes);

  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.status(201).json({ id, snapshot });
});

app.put('/api/incomes/:id', authMiddleware, (req, res) => {
  const { amount, source, frequency, date, notes } = req.body || {};
  const existing = db
    .prepare('SELECT * FROM incomes WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.userId);
  if (!existing) return res.status(404).json({ error: 'Income record not found.' });

  db.prepare(
    'UPDATE incomes SET amount = ?, source = ?, frequency = ?, date = ?, notes = ? WHERE id = ? AND user_id = ?'
  ).run(
    amount !== undefined ? Number(amount) : existing.amount,
    source !== undefined ? String(source).trim() : existing.source,
    frequency || existing.frequency,
    date || existing.date,
    notes !== undefined ? notes : existing.notes,
    req.params.id,
    req.user.userId
  );

  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.json({ snapshot });
});

app.delete('/api/incomes/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM incomes WHERE id = ? AND user_id = ?').run(req.params.id, req.user.userId);
  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.json({ snapshot });
});

// ==================== EXPENSES ====================
app.get('/api/expenses', authMiddleware, (req, res) => {
  const { category, period } = req.query;
  let rows = db
    .prepare('SELECT * FROM expenses WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(req.user.userId);

  if (category && category !== 'all') {
    rows = rows.filter((r) => r.category === category);
  }
  if (period === 'this_month') {
    const ym = new Date().toISOString().slice(0, 7);
    rows = rows.filter((r) => String(r.date).startsWith(ym));
  } else if (period === 'last_month') {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    const ym = d.toISOString().slice(0, 7);
    rows = rows.filter((r) => String(r.date).startsWith(ym));
  }
  return res.json({ expenses: rows });
});

app.post('/api/expenses', authMiddleware, (req, res) => {
  const { amount, category = 'other', description, date, isRecurring = false } = req.body || {};
  const val = Number(amount);
  if (!Number.isFinite(val) || val <= 0 || !description) {
    return res.status(400).json({ error: 'Valid positive amount and description are required.' });
  }
  const cat = EXPENSE_CATEGORIES.includes(category) ? category : 'other';
  const id = uuidv4();
  const txDate = date || new Date().toISOString().slice(0, 10);

  db.prepare(
    'INSERT INTO expenses (id, user_id, amount, category, description, date, is_actual, is_recurring) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  ).run(id, req.user.userId, val, cat, String(description).trim(), txDate, isRecurring ? 1 : 0);

  const alert = checkSpendingAlerts(req.user.userId, cat);
  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.status(201).json({ id, alert, snapshot });
});

app.put('/api/expenses/:id', authMiddleware, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM expenses WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.userId);
  if (!existing) return res.status(404).json({ error: 'Expense not found.' });

  const { amount, category, description, date, isRecurring } = req.body || {};
  const nextCat = category && EXPENSE_CATEGORIES.includes(category) ? category : existing.category;

  db.prepare(
    'UPDATE expenses SET amount = ?, category = ?, description = ?, date = ?, is_recurring = ? WHERE id = ? AND user_id = ?'
  ).run(
    amount !== undefined ? Number(amount) : existing.amount,
    nextCat,
    description !== undefined ? String(description).trim() : existing.description,
    date || existing.date,
    isRecurring !== undefined ? (isRecurring ? 1 : 0) : existing.is_recurring,
    req.params.id,
    req.user.userId
  );

  const alert = checkSpendingAlerts(req.user.userId, nextCat);
  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.json({ alert, snapshot });
});

app.delete('/api/expenses/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM expenses WHERE id = ? AND user_id = ?').run(req.params.id, req.user.userId);
  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.json({ snapshot });
});

// ==================== BUDGETS & GOALS ====================
app.put('/api/budgets', authMiddleware, (req, res) => {
  const userId = req.user.userId;
  const { monthlyBudgetTotal, categoryBudgets } = req.body || {};

  if (monthlyBudgetTotal !== undefined) {
    db.prepare("UPDATE financial_profiles SET monthly_budget_total = ?, updated_at = datetime('now') WHERE user_id = ?").run(
      Number(monthlyBudgetTotal) || 0,
      userId
    );
  }

  if (categoryBudgets && typeof categoryBudgets === 'object') {
    const upsert = db.prepare(`
      INSERT INTO category_budgets (id, user_id, category, monthly_limit)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, category) DO UPDATE SET
        monthly_limit = excluded.monthly_limit,
        updated_at = datetime('now')
    `);
    for (const [cat, limit] of Object.entries(categoryBudgets)) {
      if (EXPENSE_CATEGORIES.includes(cat)) {
        upsert.run(uuidv4(), userId, cat, Math.max(0, Number(limit) || 0));
      }
    }
  }

  const snapshot = getFinancialSnapshot(userId);
  return res.json({ snapshot });
});

app.get('/api/goals', authMiddleware, (req, res) => {
  const goals = db.prepare('SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at ASC').all(req.user.userId);
  return res.json({ goals });
});

app.post('/api/goals', authMiddleware, (req, res) => {
  const { title, targetAmount, currentAmount = 0, targetDate = '', icon = 'piggy-bank', color = '#00C9B7' } = req.body || {};
  if (!title || !Number(targetAmount) || Number(targetAmount) <= 0) {
    return res.status(400).json({ error: 'Goal title and positive target amount are required.' });
  }
  const id = uuidv4();
  const completed = Number(currentAmount) >= Number(targetAmount) ? 1 : 0;
  db.prepare(
    'INSERT INTO savings_goals (id, user_id, title, target_amount, current_amount, target_date, icon, color, completed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, req.user.userId, String(title).trim(), Number(targetAmount), Number(currentAmount) || 0, targetDate, icon, color, completed);

  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.status(201).json({ id, snapshot });
});

app.post('/api/goals/:id/contribute', authMiddleware, (req, res) => {
  const amount = Number(req.body?.amount || 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Contribution amount must be positive.' });
  }
  const goal = db
    .prepare('SELECT * FROM savings_goals WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.userId);
  if (!goal) return res.status(404).json({ error: 'Savings goal not found.' });

  const nextAmount = Math.round((Number(goal.current_amount) + amount) * 100) / 100;
  const justCompleted = nextAmount >= Number(goal.target_amount) && !goal.completed;
  const completed = nextAmount >= Number(goal.target_amount) ? 1 : 0;

  db.prepare('UPDATE savings_goals SET current_amount = ?, completed = ? WHERE id = ? AND user_id = ?').run(
    nextAmount,
    completed,
    req.params.id,
    req.user.userId
  );

  if (justCompleted) {
    createNotification(req.user.userId, {
      type: 'goal_celebration',
      title: `Goal Reached: ${goal.title}!`,
      body: `Woohoo! You hit your $${Number(goal.target_amount).toLocaleString()} target. Nemo is cheering for you!`,
      targetScreen: 'BudgetGoals',
    });
  }

  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.json({ justCompleted, snapshot });
});

app.delete('/api/goals/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM savings_goals WHERE id = ? AND user_id = ?').run(req.params.id, req.user.userId);
  const snapshot = getFinancialSnapshot(req.user.userId);
  return res.json({ snapshot });
});

// ==================== NEMO CONVERSATIONS ====================
app.get('/api/conversations', authMiddleware, (req, res) => {
  const rows = db
    .prepare(
      `SELECT c.*,
        (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) as message_count
       FROM conversations c
       WHERE c.user_id = ?
       ORDER BY c.updated_at DESC`
    )
    .all(req.user.userId);
  return res.json({ conversations: rows });
});

app.post('/api/conversations', authMiddleware, (req, res) => {
  const userId = req.user.userId;
  const snap = getFinancialSnapshot(userId);
  const firstName = (snap.profile?.name || snap.user?.name || 'there').split(' ')[0];
  const id = uuidv4();
  const title = req.body?.title || `Chat on ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;

  db.prepare('INSERT INTO conversations (id, user_id, title) VALUES (?, ?, ?)').run(id, userId, title);

  const welcomeMsg =
    snap.summary.totalMonthlyIncome > 0
      ? `Hi ${firstName}! You have $${snap.summary.availableBalance.toLocaleString()} remaining this month out of $${snap.summary.totalMonthlyIncome.toLocaleString()} income. What would you like to look at together?`
      : `Hi ${firstName}! I'm Nemo, your personal finance companion. Ask me anything about your budget, expenses, or savings goals!`;

  const suggestions = [
    'How much money do I have left this month?',
    'Where am I spending most of my money?',
    'How much should I save from my paycheck?',
  ];

  const msgId = uuidv4();
  db.prepare(
    'INSERT INTO messages (id, conversation_id, user_id, role, content, expression, suggestions) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(msgId, id, userId, 'assistant', welcomeMsg, 'happy', JSON.stringify(suggestions));

  const messages = [{ id: msgId, role: 'assistant', content: welcomeMsg, expression: 'happy', suggestions }];
  return res.status(201).json({ conversation: { id, title }, messages });
});

app.get('/api/conversations/:id', authMiddleware, (req, res) => {
  const conv = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.userId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const messages = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conv.id)
    .map((m) => ({ ...m, suggestions: parseJsonSafe(m.suggestions, []) }));

  return res.json({ conversation: conv, messages });
});

app.post('/api/conversations/:id/messages', authMiddleware, async (req, res) => {
  try {
    const userId = req.user.userId;
    const convId = req.params.id;
    const content = String(req.body?.content || '').trim();
    if (!content) return res.status(400).json({ error: 'Message content cannot be empty.' });

    const conv = db.prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?').get(convId, userId);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

    const userMsgId = uuidv4();
    db.prepare(
      'INSERT INTO messages (id, conversation_id, user_id, role, content, expression) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(userMsgId, convId, userId, 'user', content, 'happy');

    // Update conversation title on first user prompt
    const userMsgCount = db
      .prepare("SELECT COUNT(*) as c FROM messages WHERE conversation_id = ? AND role = 'user'")
      .get(convId);
    if (userMsgCount.c === 1) {
      const smartTitle = content.length > 42 ? `${content.slice(0, 39)}...` : content;
      db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(smartTitle, convId);
    }

    const historyRows = db
      .prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(convId);

    // Cross-conversation memory summary
    const priorConvs = db
      .prepare('SELECT title FROM conversations WHERE user_id = ? AND id != ? ORDER BY updated_at DESC LIMIT 3')
      .all(userId, convId);
    const recentHistorySummary =
      priorConvs.length > 0 ? `Recent past topics: ${priorConvs.map((p) => p.title).join('; ')}` : '';

    const snapshot = getFinancialSnapshot(userId);
    const nemoResp = await generateNemoResponse({
      snapshot,
      conversationMessages: historyRows,
      userMessage: content,
      recentHistorySummary,
    });

    const botMsgId = uuidv4();
    db.prepare(
      'INSERT INTO messages (id, conversation_id, user_id, role, content, expression, suggestions) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      botMsgId,
      convId,
      userId,
      'assistant',
      nemoResp.reply,
      nemoResp.expression || 'happy',
      JSON.stringify(nemoResp.suggestions || [])
    );

    db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(convId);

    const messages = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(convId)
      .map((m) => ({ ...m, suggestions: parseJsonSafe(m.suggestions, []) }));

    return res.json({
      reply: {
        id: botMsgId,
        role: 'assistant',
        content: nemoResp.reply,
        expression: nemoResp.expression,
        suggestions: nemoResp.suggestions,
      },
      messages,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Nemo had trouble responding. Please try again.' });
  }
});

app.delete('/api/conversations/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(req.params.id, req.user.userId);
  return res.json({ ok: true });
});

app.delete('/api/conversations', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user.userId);
  return res.json({ ok: true });
});

// ==================== NOTIFICATIONS ====================
app.get('/api/notifications/preferences', authMiddleware, (req, res) => {
  let prefs = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.userId);
  if (!prefs) {
    db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(req.user.userId);
    prefs = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.userId);
  }
  return res.json({
    preferences: {
      budget_reminders: Boolean(prefs.budget_reminders),
      goal_reminders: Boolean(prefs.goal_reminders),
      spending_alerts: Boolean(prefs.spending_alerts),
      monthly_summary: Boolean(prefs.monthly_summary),
      reminder_hour: prefs.reminder_hour,
      reminder_minute: prefs.reminder_minute,
    },
  });
});

app.put('/api/notifications/preferences', authMiddleware, (req, res) => {
  const b = req.body || {};
  const existing = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.userId);
  if (!existing) {
    db.prepare('INSERT INTO notification_preferences (user_id) VALUES (?)').run(req.user.userId);
  }
  const cur = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.userId);
  db.prepare(
    `UPDATE notification_preferences SET
      budget_reminders = ?,
      goal_reminders = ?,
      spending_alerts = ?,
      monthly_summary = ?,
      reminder_hour = ?,
      reminder_minute = ?,
      updated_at = datetime('now')
    WHERE user_id = ?`
  ).run(
    b.budget_reminders !== undefined ? (b.budget_reminders ? 1 : 0) : cur.budget_reminders,
    b.goal_reminders !== undefined ? (b.goal_reminders ? 1 : 0) : cur.goal_reminders,
    b.spending_alerts !== undefined ? (b.spending_alerts ? 1 : 0) : cur.spending_alerts,
    b.monthly_summary !== undefined ? (b.monthly_summary ? 1 : 0) : cur.monthly_summary,
    b.reminder_hour !== undefined ? Number(b.reminder_hour) : cur.reminder_hour,
    b.reminder_minute !== undefined ? Number(b.reminder_minute) : cur.reminder_minute,
    req.user.userId
  );

  const updated = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(req.user.userId);
  return res.json({
    preferences: {
      budget_reminders: Boolean(updated.budget_reminders),
      goal_reminders: Boolean(updated.goal_reminders),
      spending_alerts: Boolean(updated.spending_alerts),
      monthly_summary: Boolean(updated.monthly_summary),
      reminder_hour: updated.reminder_hour,
      reminder_minute: updated.reminder_minute,
    },
  });
});

app.get('/api/notifications', authMiddleware, (req, res) => {
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user.userId)
    .map((n) => ({ ...n, read: Boolean(n.read) }));
  return res.json({ notifications });
});

app.post('/api/notifications/test', authMiddleware, (req, res) => {
  const snap = getFinancialSnapshot(req.user.userId);
  const id = createNotification(req.user.userId, {
    type: 'budget_reminder',
    title: 'Nemo Monthly Check-in',
    body: `You have $${snap.summary.availableBalance.toLocaleString()} left this month. Tap to review your budget!`,
    targetScreen: 'BudgetGoals',
  });
  const notif = db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
  return res.status(201).json({ notification: { ...notif, read: Boolean(notif.read) } });
});

app.put('/api/notifications/read-all', authMiddleware, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.userId);
  return res.json({ ok: true });
});

app.put('/api/notifications/:id/read', authMiddleware, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.userId);
  return res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Nemo AI Backend listening on http://localhost:${PORT}`);
});
