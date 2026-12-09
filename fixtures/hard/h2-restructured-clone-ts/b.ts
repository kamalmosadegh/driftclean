// H2 (restructured): same job as scoreApplicant — statements reordered,
// branches swapped with negated conditions, for-loop rewritten as while.
export function rateBorrower(borrower: any) {
  if (!borrower || typeof borrower !== "object") {
    throw new TypeError("Invalid borrower payload");
  }
  const late = Number(borrower.latePayments || 0);
  let score = 600;
  let i = 0;
  while (i < late) {
    score -= 25;
    i += 1;
  }
  const income = Number(borrower.monthlyIncome || 0);
  const debts = Number(borrower.monthlyDebts || 0);
  const ratio = income > 0 ? debts / income : 1;
  if (ratio >= 0.4) {
    score -= 80;
  } else if (ratio >= 0.2) {
    score += 60;
  } else {
    score += 120;
  }
  if (score < 300) {
    score = 300;
  }
  if (score > 850) {
    score = 850;
  }
  return { id: String(borrower.id || "anon"), score, ratio };
}
