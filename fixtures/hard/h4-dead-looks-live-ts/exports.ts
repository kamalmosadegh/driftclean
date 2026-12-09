// H4: orphanString / orphanComment look live (named in a string / comment
// elsewhere) but are never called. liveExport is really called.
// DeadType is a type-only export and must NOT be flagged.
export function orphanString(value: string) {
  if (!value || typeof value !== "string") {
    throw new TypeError("Invalid value");
  }
  const trimmed = value.trim();
  const upper = trimmed.toUpperCase();
  const parts = upper.split(" ");
  let joined = "";
  for (let i = 0; i < parts.length; i++) {
    joined += parts[i];
    if (i < parts.length - 1) {
      joined += "-";
    }
  }
  return joined;
}

export function orphanComment(value: string) {
  if (!value || typeof value !== "string") {
    throw new TypeError("Invalid value");
  }
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  const parts = lower.split(" ");
  let joined = "";
  for (let i = 0; i < parts.length; i++) {
    joined += parts[i];
    if (i < parts.length - 1) {
      joined += "_";
    }
  }
  return joined;
}

export function liveExport(value: string) {
  const trimmed = value.trim();
  const words = trimmed.split(" ");
  let count = 0;
  for (let i = 0; i < words.length; i++) {
    if (words[i].length > 0) {
      count += 1;
    }
  }
  return count;
}

export interface DeadType {
  id: string;
  label: string;
}
