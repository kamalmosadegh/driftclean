// H6 (clean control): parse an ISO date, distinct job.
export function parseIsoDate(text: string) {
  const parts = text.split("-");
  if (parts.length !== 3) {
    throw new TypeError("Expected YYYY-MM-DD");
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError("Invalid date");
  }
  return { year, month, day, epoch: date.getTime() };
}
