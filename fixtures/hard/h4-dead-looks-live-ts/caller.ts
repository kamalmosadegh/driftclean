// H4: mentions of the dead exports only inside a string and a comment.
// The string "orphanString" and the comment about orphanComment must NOT
// rescue them from DRIFT-06.
import { liveExport } from "./exports.js";

const hint = "call orphanString here if you need it";
/* TODO: orphanComment was used by the old importer, remove it later */
function countWords(text: string) {
  const hintLength = hint.length;
  const total = liveExport(text) + hintLength;
  const checked = total > 0 ? total : 0;
  return checked;
}

console.log(countWords("hello world"), hint);
