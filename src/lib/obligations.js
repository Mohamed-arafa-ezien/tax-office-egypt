// Egyptian tax obligation calendar generation.
// Deadlines follow the general regime: VAT monthly during the following
// month, payroll quarterly (Jan/Apr/Jul/Oct) + annual settlement in January,
// Form 41 withholding quarterly by end of Jan/Apr/Jul/Oct, annual income tax
// return before 1 April (individuals) / 1 May (companies).

export const OBLIGATION_TYPES = {
  vat: { label: 'إقرار قيمة مضافة', short: 'قيمة مضافة' },
  payrollQuarterly: { label: 'إقرار مرتبات ربع سنوي', short: 'مرتبات' },
  payrollAnnual: { label: 'تسوية مرتبات سنوية', short: 'تسوية مرتبات' },
  form41: { label: 'نموذج 41 خصم وإضافة', short: 'نموذج 41' },
  incomeAnnual: { label: 'إقرار ضريبة دخل سنوي', short: 'إقرار سنوي' },
};

export const STATUSES = {
  pending: { label: 'لسه', color: 'slate' },
  preparing: { label: 'بيتحضر', color: 'amber' },
  filed: { label: 'اتقدم', color: 'sky' },
  paid: { label: 'اتقدم واتسدد', color: 'emerald' },
};

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (year, month) => new Date(year, month, 0).getDate();
const iso = (year, month, day) => `${year}-${pad(month)}-${pad(Math.min(day, lastDay(year, month)))}`;

// Generate obligation records for one client for one calendar year.
// client.obligations is a map of type -> boolean (which apply to the client).
export function generateObligations(client, year) {
  const enabled = client.obligations || {};
  const out = [];
  const add = (type, period, dueDate) => out.push({
    id: `${client.id}-${type}-${period}`,
    clientId: client.id,
    type,
    period,
    dueDate,
    status: 'pending',
    filedDate: '',
    receiptNo: '',
    amount: '',
    notes: '',
  });

  if (enabled.vat) {
    for (let m = 1; m <= 12; m += 1) {
      const dueYear = m === 12 ? year + 1 : year;
      const dueMonth = m === 12 ? 1 : m + 1;
      add('vat', `${year}-${pad(m)}`, iso(dueYear, dueMonth, lastDay(dueYear, dueMonth)));
    }
  }
  if (enabled.payrollQuarterly) {
    [1, 4, 7, 10].forEach((m) => add('payrollQuarterly', `${year}-Q${Math.ceil(m / 3)}`, iso(year, m, lastDay(year, m))));
  }
  if (enabled.payrollAnnual) {
    add('payrollAnnual', `${year - 1}`, iso(year, 1, 31));
  }
  if (enabled.form41) {
    [1, 4, 7, 10].forEach((m) => add('form41', `${year}-Q${Math.ceil(m / 3)}`, iso(year, m, lastDay(year, m))));
  }
  if (enabled.incomeAnnual) {
    const isCompany = client.legalForm && client.legalForm !== 'فردي';
    add('incomeAnnual', `${year - 1}`, isCompany ? iso(year, 4, 30) : iso(year, 3, 31));
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function obligationState(obligation, todayIso) {
  if (obligation.status === 'filed' || obligation.status === 'paid') return 'done';
  if (obligation.dueDate < todayIso) return 'overdue';
  const days = Math.round((new Date(obligation.dueDate) - new Date(todayIso)) / 86400000);
  if (days <= 7) return 'dueSoon';
  return 'upcoming';
}
