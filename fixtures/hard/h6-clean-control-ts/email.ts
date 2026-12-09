// H6 (clean control): validate an email address, distinct job.
export function isValidEmail(text: string) {
  const trimmed = text.trim();
  const at = trimmed.indexOf("@");
  if (at < 1) {
    return false;
  }
  const domain = trimmed.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  if (dot < 1 || dot === domain.length - 1) {
    return false;
  }
  const local = trimmed.slice(0, at);
  const hasSpace = local.indexOf(" ") >= 0 || domain.indexOf(" ") >= 0;
  return !hasSpace && local.length > 0 && domain.length > 2;
}
