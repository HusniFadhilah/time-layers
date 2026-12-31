/** Checks for community entries. They catch obvious cases only; a human still moderates. */
export function sensitiveContent(text: string): string[] {
  const out: string[] = [];
  if (/[\w.+-]+@[\w-]+\.\w{2,}/.test(text)) out.push("email");
  if (/(?:\+62|\b08)[\d\s-]{8,}/.test(text) || /\+\d[\d\s-]{9,}/.test(text)) out.push("phone");
  if (/\b(jl\.?|jalan|gang|gg\.?)\s+[^,.;\n]{2,40}?\b(no\.?|nomor)\s*\d+/i.test(text) || /\bRT\s*\.?\s*\d+\s*\/?\s*RW/i.test(text) || /\b\d{1,5}\s+\w+\s+(street|road|avenue|lane)\b/i.test(text)) out.push("address");
  if (/\b\d{16}\b/.test(text)) out.push("id-number");
  return out;
}
