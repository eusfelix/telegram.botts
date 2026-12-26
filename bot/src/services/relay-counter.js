/**
 * Contorul agregat de mesaje relayate între agenți și Telegram.
 * Direcții: 'out' = dus (agent → Telegram), 'in' = întors (Telegram → agent).
 *
 * DB-ul ține DOAR numere pe oră și direcție (`message_counters`), nimic despre
 * conținut, user sau chat. Apelurile sunt best-effort: un eșec de contor nu
 * trebuie să blocheze niciodată mesajul în sine.
 */

/**
 * Incrementează contorul pentru direcția dată (dacă db-ul știe cum).
 * Nu aruncă niciodată și nu întoarce nimic.
 * @param {{ recordRelayedMessage?: (direction: 'out' | 'in') => Promise<boolean> }} [db]
 * @param {'out' | 'in'} direction
 */
export async function recordRelayed(db, direction) {
  try {
    await db?.recordRelayedMessage?.(direction);
  } catch {
    /* best-effort: contorul nu blochează mesajul */
  }
}
