const { CATEGORY_LABELS } = require('./financeMath');

function fmt(n) {
  return `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
}

function buildSystemContext(snapshot, recentHistorySummary) {
  const { user, profile, summary, categoryBreakdown, goals, insights } = snapshot;
  const activeCats = categoryBreakdown
    .filter((c) => c.amount > 0 || c.budgetLimit > 0)
    .map(
      (c) =>
        `- ${c.label}: ${fmt(c.amount)} (${c.source})${
          c.budgetLimit > 0 ? ` | Budget: ${fmt(c.budgetLimit)} (Remaining: ${fmt(c.remainingBudget)})` : ''
        }`
    )
    .join('\n');

  const goalsStr =
    goals.length > 0
      ? goals
          .map(
            (g) =>
              `- ${g.title}: ${fmt(g.current_amount)} / ${fmt(g.target_amount)} (${
                g.target_amount > 0 ? Math.round((g.current_amount / g.target_amount) * 100) : 0
              }%)`
          )
          .join('\n')
      : '- None set yet';

  return `You are Nemo, a warm, empathetic, practical personal finance companion.
CRITICAL GROUNDING RULES:
1. Only cite numbers present in the user's financial snapshot below. NEVER invent balances, transactions, or figures.
2. Distinguish clearly between ACTUAL recorded/statement figures and ESTIMATE figures entered during onboarding.
3. If data needed to answer precisely is missing (for example, $0 income or no expenses), tell the user clearly what is missing and ask a concise clarifying question.
4. Be personal, concise (2-5 short sentences or clean bullet points), and end with one helpful next step.
5. Return ONLY a JSON object with keys: "reply" (string), "expression" (one of: "happy", "curious", "concerned", "celebrating", "thinking"), "suggestions" (array of 2-3 short follow-up prompt strings).

USER PROFILE:
- Name: ${profile?.name || user?.name || 'Friend'}
- Employment: ${profile?.employment_status || 'Unknown'} (${profile?.occupation || 'Not specified'})
- Goals: ${(profile?.goals || []).join(', ') || 'Not specified'}
- Challenges: ${(profile?.challenges || []).join(', ') || 'Not specified'}

MONTHLY SUMMARY (${snapshot.activeMonth}):
- Total Monthly Income: ${fmt(summary.totalMonthlyIncome)} [${summary.incomeSourceType}]
- Total Monthly Expenses: ${fmt(summary.totalMonthlyExpenses)} [${summary.expenseSourceType}]
- Available Balance Left This Month: ${fmt(summary.availableBalance)} [${summary.balanceSourceType}]
- Current Savings + Goals: ${fmt(summary.totalSavings)}
- Existing Debt: ${fmt(summary.existingDebt)} (Monthly Debt Payments: ${fmt(summary.monthlyDebtRepayments)})
- Subscriptions Total: ${fmt(summary.subscriptionsTotal)}
- Monthly Budget Target: ${fmt(summary.totalMonthlyBudget)} (Remaining: ${fmt(summary.budgetRemaining)})

EXPENSE BREAKDOWN:
${activeCats || '- No expenses recorded yet'}

SAVINGS GOALS:
${goalsStr}

KEY INSIGHTS:
${insights.map((i) => `- ${i.title}: ${i.body}`).join('\n') || '- None yet'}

EARLIER CONVERSATION CONTEXT:
${recentHistorySummary || 'None'}`;
}

async function tryExternalLLM(systemPrompt, conversationMessages, userMessage) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const contents = [
        ...conversationMessages.slice(-8).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: userMessage }] },
      ];
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
          }),
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.reply) return parsed;
        }
      }
    } catch {
      // Fall back cleanly to deterministic Nemo brain
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    try {
      const messages = [
        { role: 'system', content: systemPrompt },
        ...conversationMessages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: userMessage },
      ];
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages,
          response_format: { type: 'json_object' },
          temperature: 0.4,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const raw = data?.choices?.[0]?.message?.content;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.reply) return parsed;
        }
      }
    } catch {
      // Fall back cleanly
    }
  }
  return null;
}

function deterministicNemoReply(snapshot, conversationMessages, userMessage, recentHistorySummary) {
  const q = String(userMessage || '').toLowerCase();
  const { user, profile, summary, categoryBreakdown, goals, expenses } = snapshot;
  const firstName = (profile?.name || user?.name || 'there').split(' ')[0];
  const hasIncome = summary.totalMonthlyIncome > 0;
  const hasExpenses = summary.totalMonthlyExpenses > 0;
  const sourceNote =
    summary.incomeSourceType === 'ACTUAL' && summary.expenseSourceType === 'ACTUAL'
      ? 'based on your recorded transactions'
      : 'based on your current financial profile (including estimates)';

  const sortedCats = [...categoryBreakdown].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const topCat = sortedCats[0];
  const overBudgetCats = categoryBreakdown.filter((c) => c.budgetLimit > 0 && c.amount > c.budgetLimit);
  const lastAssistantMsg = [...conversationMessages].reverse().find((m) => m.role === 'assistant');

  // Clarification if financial profile is completely empty
  if (!hasIncome && !hasExpenses) {
    return {
      reply: `Hi ${firstName}! I want to give you an accurate answer rather than guessing, and I don't see your monthly income or expenses yet. Could you tell me your approximate monthly take-home pay, or upload a bank statement / add an expense so I can calculate this for you?`,
      expression: 'curious',
      suggestions: ['Take me to onboarding', 'How do I upload a statement?', 'I earn $4,500 per month'],
    };
  }

  // Follow-up handling ("why?", "how?", "tell me more", "what about that?")
  if (
    /^(why|how|tell me more|explain|more details|what else|and then|break it down)/i.test(q.trim()) &&
    lastAssistantMsg
  ) {
    const topThree = sortedCats
      .slice(0, 3)
      .map((c) => `• ${c.label}: ${fmt(c.amount)} (${c.percentOfTotal}%)`)
      .join('\n');
    return {
      reply: `Sure, ${firstName}! Looking deeper at ${snapshot.activeMonth} (${sourceNote}):\n${topThree || '• No categorized expenses yet'}\n\nWith ${fmt(summary.totalMonthlyIncome)} coming in and ${fmt(summary.totalMonthlyExpenses)} going out, your net position is ${fmt(summary.availableBalance)}. Focusing on your top category (${topCat ? topCat.label : 'expenses'}) gives you the fastest leverage.`,
      expression: 'curious',
      suggestions: ['How can I reduce my monthly expenses?', 'How much should I save from my paycheck?'],
    };
  }

  // 1. How much money do I have left this month?
  if (/(how much.*left|left this month|available balance|remaining money|remaining balance)/i.test(q)) {
    if (!hasIncome) {
      return {
        reply: `You've recorded ${fmt(summary.totalMonthlyExpenses)} in expenses so far, ${firstName}, but your monthly income isn't entered yet. Add your income so I can tell you your exact remaining balance!`,
        expression: 'curious',
        suggestions: ['How do I add my income?', 'Where am I spending most of my money?'],
      };
    }
    const positive = summary.availableBalance >= 0;
    return {
      reply: positive
        ? `You have ${fmt(summary.availableBalance)} left this month, ${firstName} (${sourceNote}). That's ${fmt(summary.totalMonthlyIncome)} in monthly income minus ${fmt(summary.totalMonthlyExpenses)} in expenses.${summary.totalMonthlyBudget > 0 ? ` Against your ${fmt(summary.totalMonthlyBudget)} overall budget, you have ${fmt(summary.budgetRemaining)} remaining.` : ''}`
        : `Heads up, ${firstName}: you're currently ${fmt(Math.abs(summary.availableBalance))} over your monthly income (${fmt(summary.totalMonthlyExpenses)} spent vs ${fmt(summary.totalMonthlyIncome)} income). Let's look at trimming flexible categories together.`,
      expression: positive ? 'happy' : 'concerned',
      suggestions: ['Can I afford to spend more this month?', 'Where am I spending most of my money?', 'How much should I save from my paycheck?'],
    };
  }

  // 2. Where am I spending most of my money?
  if (/(where.*spending|most of my money|biggest expense|top spending|expense breakdown)/i.test(q)) {
    if (!topCat) {
      return {
        reply: `You haven't logged any expenses yet, ${firstName}. Once you add a few expenses or upload a bank statement, I'll show you your exact top categories!`,
        expression: 'curious',
        suggestions: ['How much money do I have left this month?'],
      };
    }
    const breakdownLines = sortedCats
      .slice(0, 4)
      .map((c) => `• ${c.label}: ${fmt(c.amount)} (${c.percentOfTotal}%)`)
      .join('\n');
    return {
      reply: `Your biggest expense right now is ${topCat.label} at ${fmt(topCat.amount)} (${topCat.percentOfTotal}% of your spending), ${firstName}:\n${breakdownLines}\n${overBudgetCats.length > 0 ? `\nNotice: ${overBudgetCats[0].label} is ${fmt(overBudgetCats[0].amount - overBudgetCats[0].budgetLimit)} over its budget limit.` : ''}`,
      expression: overBudgetCats.length > 0 ? 'concerned' : 'curious',
      suggestions: ['How can I reduce my monthly expenses?', 'How much am I spending on subscriptions?'],
    };
  }

  // 3. How much should I save from my paycheck?
  if (/(how much.*save|save from my paycheck|savings plan|recommend.*sav)/i.test(q)) {
    if (!hasIncome) {
      return {
        reply: `Tell me your paycheck amount and frequency first, ${firstName}, and I'll calculate a realistic savings target that still leaves room for your essentials!`,
        expression: 'curious',
        suggestions: ['Where am I spending most of my money?'],
      };
    }
    const payFreq = profile?.pay_frequency || 'monthly';
    const divisor = payFreq === 'weekly' ? 4.33 : payFreq === 'biweekly' ? 2.17 : payFreq === 'semimonthly' ? 2 : 1;
    const perPaycheckSave = Math.round(summary.recommendedSavings / divisor);
    const goalLine =
      goals.length > 0
        ? ` Putting that toward "${goals[0].title}" (${fmt(goals[0].current_amount)} of ${fmt(goals[0].target_amount)}) will move you noticeably closer.`
        : '';
    return {
      reply:
        summary.availableBalance > 0
          ? `With ${fmt(summary.availableBalance)} remaining after your ${fmt(summary.totalMonthlyExpenses)} in expenses, a healthy, comfortable target is saving ${fmt(summary.recommendedSavings)}/month (about ${fmt(perPaycheckSave)} per ${payFreq} paycheck) while keeping ${fmt(summary.availableBalance - summary.recommendedSavings)} as a spending buffer.${goalLine}`
          : `Right now your recorded expenses (${fmt(summary.totalMonthlyExpenses)}) exceed your income (${fmt(summary.totalMonthlyIncome)}), so before setting aside new savings, let's free up cash flow by reviewing non-essential spending.`,
      expression: summary.availableBalance > 0 ? 'celebrating' : 'concerned',
      suggestions: ['How can I reduce my monthly expenses?', 'What are my biggest financial commitments?'],
    };
  }

  // 4. Can I afford to spend more this month?
  if (/(afford|spend more|extra purchase|buy something|splurge)/i.test(q)) {
    const buffer = summary.availableBalance - summary.recommendedSavings;
    if (summary.availableBalance <= 0) {
      return {
        reply: `I'd hold off on extra spending this month, ${firstName}. Your expenses (${fmt(summary.totalMonthlyExpenses)}) already meet or exceed your income (${fmt(summary.totalMonthlyIncome)}).`,
        expression: 'concerned',
        suggestions: ['How can I reduce my monthly expenses?', 'Am I spending more than I earn?'],
      };
    }
    return {
      reply: `You have ${fmt(summary.availableBalance)} left this month, ${firstName}. If you set aside ${fmt(summary.recommendedSavings)} for savings, you still have about ${fmt(Math.max(0, buffer))} in safe discretionary room without hurting your goals.${overBudgetCats.length > 0 ? ` Just keep an eye on ${overBudgetCats[0].label}, which is already over budget.` : ''}`,
      expression: buffer > 100 ? 'happy' : 'curious',
      suggestions: ['How much should I save from my paycheck?', 'Where am I spending most of my money?'],
    };
  }

  // 5. Subscriptions
  if (/(subscription|recurring|memberships|streaming)/i.test(q)) {
    const subExpenses = expenses.filter((e) => e.category === 'subscriptions' || e.is_recurring);
    const subList = subExpenses
      .slice(0, 5)
      .map((s) => `• ${s.description}: ${fmt(s.amount)}`)
      .join('\n');
    return {
      reply:
        summary.subscriptionsTotal > 0
          ? `You're spending ${fmt(summary.subscriptionsTotal)}/month (${fmt(summary.subscriptionsTotal * 12)}/year) on subscriptions, ${firstName}.${subList ? `\n${subList}` : ''}\nCanceling just one or two unused memberships could add quick savings.`
          : `I don't see any recurring subscriptions recorded yet, ${firstName}. You can log them under Expenses -> Subscriptions or upload a bank statement for automatic detection.`,
      expression: summary.subscriptionsTotal > 50 ? 'curious' : 'happy',
      suggestions: ['How can I reduce my monthly expenses?', 'How much money do I have left this month?'],
    };
  }

  // 6. How can I reduce my monthly expenses?
  if (/(reduce|cut|lower|save more|trim).*expense|spend less/i.test(q)) {
    const flexibleCats = ['shopping', 'entertainment', 'subscriptions', 'groceries', 'other'];
    const flexList = sortedCats.filter((c) => flexibleCats.includes(c.category));
    const target = flexList[0] || topCat;
    if (!target) {
      return {
        reply: `Once you add your monthly expenses, ${firstName}, I'll pinpoint the exact categories where you can save without sacrificing essentials.`,
        expression: 'curious',
        suggestions: ['How much money do I have left this month?'],
      };
    }
    const save20 = Math.round(target.amount * 0.2);
    return {
      reply: `Your clearest opportunity, ${firstName}, is ${target.label} (${fmt(target.amount)}/mo). Trimming 20% there frees up ${fmt(save20)}/month (${fmt(save20 * 12)}/year)${summary.subscriptionsTotal > 0 ? `, and auditing your ${fmt(summary.subscriptionsTotal)}/mo in subscriptions can add even more.` : '.'}`,
      expression: 'happy',
      suggestions: ['How much am I spending on subscriptions?', 'How much should I save from my paycheck?'],
    };
  }

  // 7. Biggest financial commitments / debt
  if (/(commitment|debt|loan|repayment|fixed cost|obligations)/i.test(q)) {
    const housing = categoryBreakdown.find((c) => c.category === 'housing')?.amount || 0;
    const utilities = categoryBreakdown.find((c) => c.category === 'utilities')?.amount || 0;
    return {
      reply: `Here are your biggest fixed commitments, ${firstName}:\n• Housing: ${fmt(housing)}/mo\n• Utilities & Bills: ${fmt(utilities)}/mo\n• Debt Repayments: ${fmt(summary.monthlyDebtRepayments)}/mo (Total debt: ${fmt(summary.existingDebt)})\n• Other Commitments: ${fmt(summary.otherCommitments)}/mo\n\nTogether, housing and debt payments represent your core monthly obligations.`,
      expression: summary.existingDebt > 0 ? 'curious' : 'happy',
      suggestions: ['Am I spending more than I earn?', 'How much money do I have left this month?'],
    };
  }

  // 8. Am I spending more than I earn?
  if (/(more than i earn|overspending|deficit|living paycheck|cash flow)/i.test(q)) {
    const diff = summary.totalMonthlyIncome - summary.totalMonthlyExpenses;
    return {
      reply:
        diff >= 0
          ? `No — you're cash-flow positive! You earn ${fmt(summary.totalMonthlyIncome)} and spend ${fmt(summary.totalMonthlyExpenses)} (${sourceNote}), leaving a surplus of ${fmt(diff)} this month.`
          : `Yes, right now your spending (${fmt(summary.totalMonthlyExpenses)}) is ${fmt(Math.abs(diff))} higher than your income (${fmt(summary.totalMonthlyIncome)}). Let's target your top discretionary categories to get back into surplus.`,
      expression: diff >= 0 ? 'celebrating' : 'concerned',
      suggestions: ['Where am I spending most of my money?', 'How can I reduce my monthly expenses?'],
    };
  }

  // 9. Goals / Savings progress
  if (/(goal|emergency fund|savings|progress)/i.test(q)) {
    if (goals.length === 0) {
      return {
        reply: `You currently have ${fmt(summary.totalSavings)} in total savings, ${firstName}, and no specific savings goal created yet. Creating a named goal (like an Emergency Fund) helps keep your monthly surplus focused!`,
        expression: 'curious',
        suggestions: ['How much should I save from my paycheck?', 'How much money do I have left this month?'],
      };
    }
    const gLines = goals
      .map((g) => {
        const pct = g.target_amount > 0 ? Math.round((g.current_amount / g.target_amount) * 100) : 0;
        return `• ${g.title}: ${fmt(g.current_amount)} / ${fmt(g.target_amount)} (${pct}%)`;
      })
      .join('\n');
    return {
      reply: `You're making real progress, ${firstName}! Total savings sit at ${fmt(summary.totalSavings)}:\n${gLines}\n\nWith ${fmt(summary.availableBalance)} available this month, even a steady contribution keeps your momentum going.`,
      expression: 'celebrating',
      suggestions: ['How much should I save from my paycheck?', 'Can I afford to spend more this month?'],
    };
  }

  // Default personalized response using full snapshot + previous conversation memory
  const memoryNote = recentHistorySummary ? ` Picking up from what we discussed earlier,` : '';
  return {
    reply: `${memoryNote ? `Hi ${firstName}!${memoryNote}` : `Hi ${firstName}!`} Here's your live snapshot (${sourceNote}): ${fmt(summary.totalMonthlyIncome)} income, ${fmt(summary.totalMonthlyExpenses)} expenses, and ${fmt(summary.availableBalance)} left this month.${topCat ? ` Your top category is ${topCat.label} (${fmt(topCat.amount)}).` : ''} Ask me about your budget, subscriptions, debt, or savings targets anytime!`,
    expression: summary.availableBalance >= 0 ? 'happy' : 'concerned',
    suggestions: [
      'How much money do I have left this month?',
      'Where am I spending most of my money?',
      'How much should I save from my paycheck?',
    ],
  };
}

async function generateNemoResponse({ snapshot, conversationMessages, userMessage, recentHistorySummary }) {
  const systemPrompt = buildSystemContext(snapshot, recentHistorySummary);
  const llmResult = await tryExternalLLM(systemPrompt, conversationMessages, userMessage);
  if (llmResult) {
    return {
      reply: llmResult.reply,
      expression: llmResult.expression || 'happy',
      suggestions: Array.isArray(llmResult.suggestions) ? llmResult.suggestions.slice(0, 3) : [],
      provider: 'llm',
    };
  }
  const fallback = deterministicNemoReply(snapshot, conversationMessages, userMessage, recentHistorySummary);
  return {
    ...fallback,
    provider: 'nemo-local-engine',
  };
}

module.exports = {
  generateNemoResponse,
};
