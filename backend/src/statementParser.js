const pdfParseMod = require('pdf-parse');
const PDFDocument = require('pdfkit');
const { EXPENSE_CATEGORIES } = require('./db');

const CATEGORY_KEYWORDS = {
  housing: ['rent', 'mortgage', 'apartment', 'landlord', 'hoa', 'property', 'lease', 'avalon', 'equity residential'],
  groceries: ['whole foods', 'trader joe', 'kroger', 'safeway', 'aldi', 'walmart grocery', 'costco', 'publix', 'grocery', 'supermarket', 'fresh market', 'sprouts'],
  transportation: ['uber', 'lyft', 'shell', 'chevron', 'exxon', 'bp ', 'gas', 'transit', 'metro', 'mta', 'parking', 'airline', 'train', 'fuel', 'car wash', 'auto'],
  utilities: ['electric', 'water', 'pg&e', 'coned', 'verizon', 'at&t', 't-mobile', 'comcast', 'xfinity', 'internet', 'utility', 'power', 'gas bill', 'sewer'],
  shopping: ['amazon', 'target', 'best buy', 'nike', 'zara', 'apple store', 'walmart', 'ikea', 'nordstrom', 'clothing', 'retail', 'etsy', 'ebay'],
  entertainment: ['amc', 'cinema', 'movie', 'ticketmaster', 'concert', 'bowling', 'arcade', 'dining', 'restaurant', 'chipotle', 'starbucks', 'cafe', 'bar ', 'doordash', 'ubereats'],
  subscriptions: ['netflix', 'spotify', 'hulu', 'disney', 'icloud', 'adobe', 'youtube', 'chatgpt', 'openai', 'gym', 'planet fitness', 'equinox', 'patreon', 'prime membership', 'subscription'],
  healthcare: ['cvs', 'walgreens', 'pharmacy', 'clinic', 'hospital', 'dental', 'vision', 'doctor', 'medical', 'health', 'copay', 'labcorp'],
};

const INCOME_KEYWORDS = [
  'payroll',
  'direct deposit',
  'salary',
  'employer',
  'paycheck',
  'ach credit',
  'deposit',
  'dividend',
  'interest earned',
  'refund',
  'freelance',
  'stripe payout',
  'gusto',
  'adp ',
];

function classifyCategory(description) {
  const lower = String(description || '').toLowerCase();
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) {
      return cat;
    }
  }
  return 'other';
}

function normalizeDateString(rawDate) {
  const cleaned = rawDate.trim();
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }
  // MM/DD/YYYY or MM-DD-YYYY or MM/DD/YY
  const mdy = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (mdy) {
    const month = mdy[1].padStart(2, '0');
    const day = mdy[2].padStart(2, '0');
    let year = mdy[3] || String(new Date().getFullYear());
    if (year.length === 2) year = `20${year}`;
    return `${year}-${month}-${day}`;
  }
  // Month DD, YYYY e.g. Dec 01, 2026 or 01 Dec 2026
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function extractTransactionsFromText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items = [];
  // Patterns for lines like:
  // 2026-12-01   ACME CORP PAYROLL DEPOSIT   +$3,200.00
  // 12/03/2026   Whole Foods Market          -$124.50
  // 12/05        Netflix.com                  $15.99 CR / DR
  const lineRegex =
    /^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?|[A-Za-z]{3,9}\s+\d{1,2}(?:,\s*\d{4})?)\s+(.+?)\s+([+\-]?\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{2})|\([+\-]?\s*\$?\s*\d{1,3}(?:,\d{3})*(?:\.\d{2})\))\s*(CR|DR|CREDIT|DEBIT)?$/i;

  for (const line of lines) {
    // Skip obvious header/summary lines
    if (/^(date|opening balance|closing balance|ending balance|total|account number|statement period|page \d)/i.test(line)) {
      continue;
    }

    const match = line.match(lineRegex);
    if (!match) continue;

    const rawDate = match[1];
    const description = match[2].replace(/\s{2,}/g, ' ').trim();
    const rawAmountStr = match[3];
    const flag = (match[4] || '').toUpperCase();

    if (/balance|total\s+(debits|credits|deposits|withdrawals)/i.test(description)) {
      continue;
    }

    const isNegativeParen = rawAmountStr.startsWith('(') && rawAmountStr.endsWith(')');
    const hasMinus = rawAmountStr.includes('-') || isNegativeParen || flag === 'DR' || flag === 'DEBIT';
    const hasPlus = rawAmountStr.includes('+') || flag === 'CR' || flag === 'CREDIT';
    const numeric = Number(rawAmountStr.replace(/[^0-9.]/g, ''));

    if (!Number.isFinite(numeric) || numeric <= 0) continue;

    const descLower = description.toLowerCase();
    const matchesIncomeKeyword = INCOME_KEYWORDS.some((kw) => descLower.includes(kw));

    let type = 'expense';
    if (hasPlus || (!hasMinus && matchesIncomeKeyword)) {
      type = 'income';
    }

    const category = type === 'income' ? 'income' : classifyCategory(description);
    const isRecurring =
      type === 'expense' &&
      (category === 'subscriptions' ||
        category === 'housing' ||
        category === 'utilities' ||
        /monthly|autopay|membership/i.test(descLower));

    items.push({
      id: `tx_${items.length + 1}_${Date.now()}`,
      date: normalizeDateString(rawDate),
      description,
      amount: Math.round(numeric * 100) / 100,
      type,
      category: type === 'income' ? 'income' : EXPENSE_CATEGORIES.includes(category) ? category : 'other',
      isRecurring,
      included: true,
    });
  }

  return items;
}

function summarizeExtractedItems(items) {
  const included = items.filter((i) => i.included !== false);
  const totalIncome = Math.round(
    included.filter((i) => i.type === 'income').reduce((s, i) => s + Number(i.amount || 0), 0) * 100
  ) / 100;
  const totalExpenses = Math.round(
    included.filter((i) => i.type === 'expense').reduce((s, i) => s + Number(i.amount || 0), 0) * 100
  ) / 100;

  const byCategory = {};
  for (const cat of EXPENSE_CATEGORIES) byCategory[cat] = 0;
  for (const tx of included.filter((i) => i.type === 'expense')) {
    const cat = EXPENSE_CATEGORIES.includes(tx.category) ? tx.category : 'other';
    byCategory[cat] = Math.round((byCategory[cat] + Number(tx.amount || 0)) * 100) / 100;
  }

  const dates = included.map((i) => i.date).filter(Boolean).sort();
  return {
    transactionCount: included.length,
    incomeCount: included.filter((i) => i.type === 'income').length,
    expenseCount: included.filter((i) => i.type === 'expense').length,
    totalIncome,
    totalExpenses,
    netCashFlow: Math.round((totalIncome - totalExpenses) * 100) / 100,
    byCategory,
    periodStart: dates[0] || null,
    periodEnd: dates[dates.length - 1] || null,
  };
}

async function parseBankStatementPdf(buffer, filename) {
  if (!buffer || buffer.length === 0) {
    const err = new Error('The uploaded file is empty. Please choose a valid PDF bank statement.');
    err.code = 'EMPTY_FILE';
    throw err;
  }

  const header = buffer.slice(0, 5).toString('utf8');
  if (!header.startsWith('%PDF-')) {
    const err = new Error(`"${filename}" does not appear to be a valid PDF document.`);
    err.code = 'INVALID_PDF';
    throw err;
  }

  let parsedText = '';
  let pageCount = 1;
  try {
    if (typeof pdfParseMod.PDFParse === 'function') {
      const parser = new pdfParseMod.PDFParse({ data: buffer });
      try {
        const res = await parser.getText();
        parsedText = res?.text || '';
        pageCount = res?.total || (Array.isArray(res?.pages) ? res.pages.length : 1) || 1;
      } finally {
        if (typeof parser.destroy === 'function') {
          await parser.destroy().catch(() => {});
        }
      }
    } else if (typeof pdfParseMod === 'function') {
      const res = await pdfParseMod(buffer);
      parsedText = res?.text || '';
      pageCount = res?.numpages || 1;
    } else {
      throw new Error('Unsupported pdf-parse module export');
    }
  } catch (e) {
    const err = new Error('Could not decode this PDF file. It may be password-protected or corrupted.');
    err.code = 'PDF_DECODE_ERROR';
    throw err;
  }

  const text = parsedText.trim();
  if (text.length < 20) {
    const err = new Error(
      'No selectable text was found in this PDF. Scanned image-only statements cannot be read automatically—please upload a digital PDF bank statement or enter figures manually.'
    );
    err.code = 'NO_TEXT_FOUND';
    throw err;
  }

  const items = extractTransactionsFromText(text);
  if (items.length === 0) {
    const err = new Error(
      'We read the PDF text, but could not recognize standard transaction lines (date, description, amount). Please try another statement or continue with manual entry.'
    );
    err.code = 'NO_TRANSACTIONS_MATCHED';
    throw err;
  }

  return {
    pageCount,
    items,
    summary: summarizeExtractedItems(items),
  };
}

function generateSampleStatementPdfBuffer(userName = 'Alex Rivera') {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44, size: 'LETTER' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const now = new Date();
    const ym = now.toISOString().slice(0, 7);

    doc.fontSize(18).text('HORIZON NATIONAL BANK — MONTHLY STATEMENT', { align: 'left' });
    doc.moveDown(0.3);
    doc.fontSize(10).text(`Account Holder: ${userName}`);
    doc.text(`Account Number: **** 4829    Statement Period: ${ym}-01 to ${ym}-28`);
    doc.moveDown(1);
    doc.fontSize(11).text('Date          Description                                       Amount');
    doc.moveTo(44, doc.y + 2).lineTo(560, doc.y + 2).stroke();
    doc.moveDown(0.5);

    const rows = [
      [`${ym}-01`, 'GUSTO PAYROLL DIRECT DEPOSIT', '+$2,600.00'],
      [`${ym}-02`, 'AVALON APARTMENTS MONTHLY RENT', '-$1,450.00'],
      [`${ym}-04`, 'TRADER JOES GROCERY #104', '-$118.40'],
      [`${ym}-05`, 'CONED ELECTRIC UTILITY AUTOPAY', '-$94.20'],
      [`${ym}-06`, 'VERIZON WIRELESS & INTERNET', '-$78.00'],
      [`${ym}-08`, 'NETFLIX.COM SUBSCRIPTION', '-$15.99'],
      [`${ym}-09`, 'SPOTIFY PREMIUM MEMBERSHIP', '-$11.99'],
      [`${ym}-11`, 'UBER TRIP CITY TRANSIT', '-$28.50'],
      [`${ym}-12`, 'SHELL GAS STATION', '-$46.80'],
      [`${ym}-14`, 'WHOLE FOODS MARKET', '-$142.65'],
      [`${ym}-15`, 'GUSTO PAYROLL DIRECT DEPOSIT', '+$2,600.00'],
      [`${ym}-16`, 'FREELANCE DESIGN STRIPE PAYOUT', '+$450.00'],
      [`${ym}-17`, 'AMAZON.COM RETAIL SHOPPING', '-$134.90'],
      [`${ym}-19`, 'CVS PHARMACY HEALTHCARE', '-$38.50'],
      [`${ym}-21`, 'AMC CINEMAS & DINING OUT', '-$64.00'],
      [`${ym}-22`, 'PLANET FITNESS GYM SUBSCRIPTION', '-$24.99'],
      [`${ym}-24`, 'TRADER JOES GROCERY #104', '-$109.15'],
      [`${ym}-26`, 'TARGET HOUSEHOLD SHOPPING', '-$82.30'],
    ];

    doc.font('Courier').fontSize(9.5);
    for (const [d, desc, amt] of rows) {
      const paddedDesc = desc.padEnd(44, ' ');
      doc.text(`${d}    ${paddedDesc} ${amt.padStart(12, ' ')}`);
    }

    doc.end();
  });
}

module.exports = {
  parseBankStatementPdf,
  summarizeExtractedItems,
  generateSampleStatementPdfBuffer,
};
