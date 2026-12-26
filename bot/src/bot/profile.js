/**
 * Profilul botului în Telegram: lista de comenzi (meniul „/"), descrierea
 * (ecranul gol al chatului, înainte de START) și descrierea scurtă (pagina
 * botului / partajare). Setate la pornire, per limbă: implicit EN + `ro`.
 * Best-effort — o eroare de API nu oprește botul.
 */

const COMMANDS = {
  en: [
    { command: 'start', description: '🏠 Main menu' },
    { command: 'agents', description: '🤖 Your agents' },
    { command: 'agent', description: '➕ Register or revoke an agent' },
    { command: 'replies', description: '💬 Telegram → agent replies on/off' },
    { command: 'language', description: '🌐 Change language' },
    { command: 'help', description: '📖 Commands and help' },
  ],
  ro: [
    { command: 'start', description: '🏠 Meniul principal' },
    { command: 'agents', description: '🤖 Agenții tăi' },
    { command: 'agent', description: '➕ Înregistrează sau revocă un agent' },
    { command: 'replies', description: '💬 Răspunsuri Telegram → agent pornit/oprit' },
    { command: 'language', description: '🌐 Schimbă limba' },
    { command: 'help', description: '📖 Comenzi și ajutor' },
  ],
};

const DESCRIPTION = {
  en:
    'HeyHuman connects your AI agents to Telegram. Any MCP-capable agent can message you when it finishes or needs a decision — and you answer with a tap or a reply, right from your phone.\n\nTap START to begin.',
  ro:
    'HeyHuman îți leagă agenții AI de Telegram. Orice agent compatibil MCP îți poate scrie când termină sau are nevoie de o decizie — iar tu răspunzi cu un tap sau un reply, direct de pe telefon.\n\nApasă START ca să începi.',
};

const SHORT_DESCRIPTION = {
  en: 'Your AI agents message you on Telegram. You answer from your phone.',
  ro: 'Agenții tăi AI îți scriu pe Telegram. Tu răspunzi de pe telefon.',
};

/** Limbile cu variantă proprie; `en` e și varianta implicită (fără language_code). */
export const PROFILE_LANGUAGES = Object.keys(COMMANDS);

/**
 * @param {{ setMyCommands: Function, setMyDescription: Function, setMyShortDescription: Function }} api
 * @param {{ warn: Function }} [logger]
 */
export async function setupBotProfile(api, logger) {
  const jobs = [];
  // Varianta implicită (fără language_code) = engleza, apoi override pe `ro`.
  for (const [lang, code] of [['en', undefined], ['en', 'en'], ['ro', 'ro']]) {
    const extra = code ? { language_code: code } : {};
    jobs.push(
      api.setMyCommands(COMMANDS[lang], extra),
      api.setMyDescription(DESCRIPTION[lang], extra),
      api.setMyShortDescription(SHORT_DESCRIPTION[lang], extra)
    );
  }
  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length > 0) {
    logger?.warn(
      `Profil bot: ${failed.length}/${results.length} apeluri eșuate:`,
      failed[0].reason?.message ?? failed[0].reason
    );
  }
  return { ok: results.length - failed.length, failed: failed.length };
}

export { COMMANDS, DESCRIPTION, SHORT_DESCRIPTION };
