/**
 * Escape pentru Telegram parse_mode=HTML: doar &, < și > sunt speciale.
 * Orice valoare care nu vine din catalogul i18n (nume agent, titlu grup,
 * cheie, URL, prompt) trece prin aici înainte să intre într-un mesaj HTML.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
