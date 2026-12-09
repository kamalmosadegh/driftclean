// H2 (original): score an applicant from income, debts and history.
export function scoreApplicant(applicant: any) {
  if (!applicant || typeof applicant !== "object") {
    throw new TypeError("Invalid applicant payload");
  }
  const income = Number(applicant.monthlyIncome || 0);
  const debts = Number(applicant.monthlyDebts || 0);
  const ratio = income > 0 ? debts / income : 1;
  let score = 600;
  if (ratio < 0.2) {
    score += 120;
  } else if (ratio < 0.4) {
    score += 60;
  } else {
    score -= 80;
  }
  const late = Number(applicant.latePayments || 0);
  for (let i = 0; i < late; i++) {
    score -= 25;
  }
  if (score > 850) {
    score = 850;
  }
  if (score < 300) {
    score = 300;
  }
  return { id: String(applicant.id || "anon"), score, ratio };
}
