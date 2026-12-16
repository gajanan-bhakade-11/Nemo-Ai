const { db, EXPENSE_CATEGORIES, parseJsonSafe } = require('./db');

const CATEGORY_LABELS = {
  housing: 'Rent & Housing',
  groceries: 'Groceries',
  transportation: 'Transportation',
  utilities: 'Utilities & Bills',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
  subscriptions: 'Subscriptions',
  healthcare: 'Healthcare',
  other: 'Other',
};

function normalizeMonthlyAmount(amount, frequency) {
  const val = Number(amount) || 0;
  switch (frequency) {
    case 'weekly':
      return Math.round((val * 52) / 12);
    case 'biweekly':
      return Math.round((val * 26) / 12);
    case 'semimonthly':
      return Math.round(val * 2);
    case 'annual':
      return Math.round(val / 12);
    case 'monthly':
    default:
      return Math.round(val);
  }
}

function getMonthKey(dateStr) {
  if (!dateStr) return new Date().toISOString().slice(0, 7);
  return String(dateStr).slice(0, 7);
}

function getFinancialSnapshot(userId, targetMonth) {
  const monthKey = targetMonth || new Date().toISOString().slice(0, 7);

  const user = db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?').get(userId);
  const profileRow = db.prepare('SELECT * FROM financial_profiles WHERE user_id = ?').get(userId);

  const profile = profileRow
    ? {
        ...profileRow,
        additional_income_sources: parseJsonSafe(profileRow.additional_income_sources, []),
        expense_estimates: parseJsonSafe(profileRow.expense_estimates, {}),
        goals: parseJsonSafe(profileRow.goals, []),
        challenges: parseJsonSafe(profileRow.challenges, []),
        completed_sections: parseJsonSafe(profileRow.completed_sections, []),
        onboarding_completed: Boolean(profileRow.onboarding_completed),
        statement_uploaded: Boolean(profileRow.statement_uploaded),
      }
    : null;

  const allIncomes = db
    .prepare('SELECT * FROM incomes WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(userId);
  const allExpenses = db
    .prepare('SELECT * FROM expenses WHERE user_id = ? ORDER BY date DESC, created_at DESC')
    .all(userId);

  const monthIncomes = allIncomes.filter((i) => getMonthKey(i.date) === monthKey);
  const monthExpenses = allExpenses.filter((e) => getMonthKey(e.date) === monthKey);

  // If the current calendar month has no transactions yet, check the most recent month that has statement/logged transactions
  let activeMonthKey = monthKey;
  let scopedIncomes = monthIncomes;
  let scopedExpenses = monthExpenses;
  if (scopedIncomes.length === 0 && scopedExpenses.length === 0 && (allIncomes.length > 0 || allExpenses.length > 0)) {
    const latestDate = [allIncomes[0]?.date, allExpenses[0]?.date].filter(Boolean).sort().reverse()[0];
    if (latestDate) {
      activeMonthKey = getMonthKey(latestDate);
      scopedIncomes = allIncomes.filter((i) => getMonthKey(i.date) === activeMonthKey);
      scopedExpenses = allExpenses.filter((e) => getMonthKey(e.date) === activeMonthKey);
    }
  }

  // Actual recorded amounts
  const actualMonthlyIncome = scopedIncomes.reduce(
    (sum, item) => sum + normalizeMonthlyAmount(item.amount, item.frequency || 'monthly'),
    0
  );
  const actualMonthlyExpenses = scopedExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  // Estimate amounts from onboarding
  const estimatedMonthlyIncome = profile ? Number(profile.monthly_income_estimate || 0) : 0;
  const expenseEstimatesObj = profile?.expense_estimates || {};
  const estimatedCategoryTotals = {};
  let estimatedMonthlyExpenses = 0;
  for (const cat of EXPENSE_CATEGORIES) {
    const val = Number(expenseEstimatesObj[cat] || 0);
    estimatedCategoryTotals[cat] = val;
    estimatedMonthlyExpenses += val;
  }
  const debtRepaymentEstimate = Number(profile?.monthly_debt_repayments || 0);
  const otherCommitmentsEstimate = Number(profile?.other_commitments || 0);

  // Combine clearly while preserving data provenance!
  const hasActualIncome = scopedIncomes.length > 0;
  const hasActualExpenses = scopedExpenses.length > 0;

  const totalMonthlyIncome = hasActualIncome ? actualMonthlyIncome : estimatedMonthlyIncome;
  const incomeSourceType = hasActualIncome ? 'ACTUAL' : estimatedMonthlyIncome > 0 ? 'ESTIMATE' : 'NONE';

  // Category breakdown: prefer actual per-category where recorded, or fall back cleanly with clear provenance
  const actualByCategory = {};
  for (const cat of EXPENSE_CATEGORIES) actualByCategory[cat] = 0;
  for (const exp of scopedExpenses) {
    const c = EXPENSE_CATEGORIES.includes(exp.category) ? exp.category : 'other';
    actualByCategory[c] += Number(exp.amount || 0);
  }

  const budgetsRows = db.prepare('SELECT * FROM category_budgets WHERE user_id = ?').all(userId);
  const budgetMap = {};
  for (const b of budgetsRows) {
    budgetMap[b.category] = Number(b.monthly_limit || 0);
  }

  const categoryBreakdown = EXPENSE_CATEGORIES.map((cat) => {
    const actualSpent = Math.round(actualByCategory[cat] || 0);
    const estimatedSpent = Math.round(estimatedCategoryTotals[cat] || 0);
    const effectiveSpent = hasActualExpenses ? actualSpent : estimatedSpent;
    const budgetLimit = budgetMap[cat] || 0;
    const remainingBudget = budgetLimit > 0 ? Math.round(budgetLimit - effectiveSpent) : null;
    return {
      category: cat,
      label: CATEGORY_LABELS[cat] || cat,
      actual: actualSpent,
      estimate: estimatedSpent,
      amount: effectiveSpent,
      source: hasActualExpenses ? 'ACTUAL' : estimatedSpent > 0 ? 'ESTIMATE' : 'NONE',
      budgetLimit,
      remainingBudget,
      percentOfTotal: 0, // computed below
    };
  });

  const totalCategoryExpenses = categoryBreakdown.reduce((s, c) => s + c.amount, 0);
  const totalCommitments = debtRepaymentEstimate + otherCommitmentsEstimate;
  const totalMonthlyExpenses = totalCategoryExpenses + (hasActualExpenses ? 0 : totalCommitments);
  const expenseSourceType = hasActualExpenses ? 'ACTUAL' : estimatedMonthlyExpenses > 0 ? 'ESTIMATE' : 'NONE';

  for (const row of categoryBreakdown) {
    row.percentOfTotal = totalCategoryExpenses > 0 ? Math.round((row.amount / totalCategoryExpenses) * 100) : 0;
  }

  const availableBalance = Math.round(totalMonthlyIncome - totalMonthlyExpenses);
  const goals = db.prepare('SELECT * FROM savings_goals WHERE user_id = ? ORDER BY created_at ASC').all(userId);
  const totalGoalSaved = goals.reduce((s, g) => s + Number(g.current_amount || 0), 0);
  const totalSavings = Math.round(Number(profile?.current_savings || 0) + totalGoalSaved);

  const recurringExpenses = scopedExpenses.filter((e) => e.is_recurring || e.category === 'subscriptions');
  const subscriptionsTotal = Math.round(
    scopedExpenses
      .filter((e) => e.category === 'subscriptions')
      .reduce((s, e) => s + Number(e.amount || 0), 0) ||
      estimatedCategoryTotals.subscriptions ||
      0
  );

  const totalMonthlyBudget =
    Number(profile?.monthly_budget_total || 0) ||
    Object.values(budgetMap).reduce((s, v) => s + Number(v || 0), 0) ||
    Math.round(totalMonthlyIncome * 0.8);

  const recommendedSavings = availableBalance > 0 ? Math.round(availableBalance * 0.55) : 0;

  // Build Personalized Financial Insights dynamically from real numbers
  const insights = [];
  const sortedCats = [...categoryBreakdown].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);
  if (sortedCats.length > 0) {
    const top = sortedCats[0];
    insights.push({
      id: 'largest-expense',
      type: 'info',
      title: `Your largest monthly expense is ${top.label}`,
      body: `${top.label} accounts for $${top.amount.toLocaleString()} (${top.percentOfTotal}% of your category spending) this month.`,
      expression: 'curious',
    });
  }

  const overBudget = categoryBreakdown.filter((c) => c.budgetLimit > 0 && c.amount > c.budgetLimit);
  if (overBudget.length > 0) {
    const worst = overBudget[0];
    insights.push({
      id: `over-budget-${worst.category}`,
      type: 'warning',
      title: `You are spending more than your planned ${worst.label.toLowerCase()} budget`,
      body: `You've spent $${worst.amount.toLocaleString()} vs your $${worst.budgetLimit.toLocaleString()} limit ($${(worst.amount - worst.budgetLimit).toLocaleString()} over).`,
      expression: 'concerned',
    });
  }

  if (subscriptionsTotal > 0 || recurringExpenses.length >= 2) {
    insights.push({
      id: 'recurring-subs',
      type: 'tip',
      title: 'Recurring subscriptions detected',
      body: `You have ${recurringExpenses.length > 0 ? recurringExpenses.length : 'monthly'} recurring charges totaling $${subscriptionsTotal.toLocaleString()}/mo in subscriptions.`,
      expression: 'curious',
    });
  }

  if (totalMonthlyIncome > 0 && availableBalance > 0) {
    insights.push({
      id: 'surplus-remaining',
      type: 'positive',
      title: 'You have money remaining after recorded expenses',
      body: `You have $${availableBalance.toLocaleString()} left this month. Setting aside $${recommendedSavings.toLocaleString()} keeps your savings momentum strong.`,
      expression: 'happy',
    });
  } else if (totalMonthlyIncome > 0 && availableBalance < 0) {
    insights.push({
      id: 'deficit-alert',
      type: 'warning',
      title: 'Expenses exceed your monthly income',
      body: `Your expenses exceed income by $${Math.abs(availableBalance).toLocaleString()}. Reviewing discretionary categories like shopping and entertainment can help close the gap.`,
      expression: 'concerned',
    });
  }

  const discretionary = (actualByCategory.shopping || estimatedCategoryTotals.shopping || 0) +
    (actualByCategory.entertainment || estimatedCategoryTotals.entertainment || 0);
  if (discretionary > 0 && totalMonthlyIncome > 0 && discretionary / totalMonthlyIncome > 0.12) {
    insights.push({
      id: 'discretionary-opportunity',
      type: 'tip',
      title: 'Opportunity to boost your savings',
      body: `Trimming 20% from shopping & entertainment ($${Math.round(discretionary * 0.2).toLocaleString()}/mo) could accelerate your goals by $${Math.round(discretionary * 0.2 * 12).toLocaleString()}/year.`,
      expression: 'happy',
    });
  }

  const statements = db
    .prepare('SELECT id, filename, file_size, page_count, status, raw_summary, created_at FROM bank_statements WHERE user_id = ? ORDER BY created_at DESC LIMIT 5')
    .all(userId)
    .map((s) => ({ ...s, raw_summary: parseJsonSafe(s.raw_summary, {}) }));

  return {
    user,
    profile,
    activeMonth: activeMonthKey,
    summary: {
      totalMonthlyIncome,
      actualMonthlyIncome,
      estimatedMonthlyIncome,
      incomeSourceType,
      totalMonthlyExpenses,
      actualMonthlyExpenses,
      estimatedMonthlyExpenses,
      expenseSourceType,
      availableBalance,
      balanceSourceType:
        incomeSourceType === 'ACTUAL' && expenseSourceType === 'ACTUAL'
          ? 'CALCULATED · ACTUAL DATA'
          : incomeSourceType === 'NONE' && expenseSourceType === 'NONE'
          ? 'NOT SET'
          : 'CALCULATED · INCLUDES ESTIMATES',
      currentSavings: Number(profile?.current_savings || 0),
      totalGoalSaved,
      totalSavings,
      existingDebt: Number(profile?.existing_debt || 0),
      monthlyDebtRepayments: debtRepaymentEstimate,
      otherCommitments: otherCommitmentsEstimate,
      subscriptionsTotal,
      totalMonthlyBudget,
      budgetRemaining: Math.round(totalMonthlyBudget - totalMonthlyExpenses),
      recommendedSavings,
    },
    categoryBreakdown,
    incomes: allIncomes,
    expenses: allExpenses,
    recentTransactions: [
      ...allIncomes.map((i) => ({ ...i, txType: 'income', category: 'income', description: i.source })),
      ...allExpenses.map((e) => ({ ...e, txType: 'expense' })),
    ]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 15),
    goals,
    insights,
    statements,
  };
}

module.exports = {
  CATEGORY_LABELS,
  normalizeMonthlyAmount,
  getFinancialSnapshot,
};
