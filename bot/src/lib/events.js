/**
 * Bus de evenimente intern (Node EventEmitter, fără stare).
 *
 * Botul și serverul MCP rulează în același proces (vezi index.js), dar nu se
 * cunosc între ele. Evenimentele decuplează comunicarea: handler-ul /replies
 * emite când utilizatorul își schimbă starea, iar serverul MCP ascultă și își
 * ajustează tool-urile de input ale sesiunilor userului (ascunde/arată).
 *
 * ATENȚIE: acest bus este o strată de UX/hardening, NU o graniță de
 * securitate. Starea reală (/replies off) e aplicată la fiecare apel de tool
 * (REPLIES_DISABLED_ERROR) și la ingestia mesajelor, independent de el.
 */

import { EventEmitter } from 'node:events';

/**
 * Eveniment emis când utilizatorul își schimbă starea /replies (on|off).
 * Payload: { userId: number, enabled: boolean } — userId = users.id din DB
 * (același spațiu de ID-uri cu agent.user_id din sesiunile MCP).
 */
export const REPLIES_CHANGED = 'replies:changed';

/** Creează bus-ul intern (o singură instanță în proces, împărtășită de bot și MCP). */
export function createEventBus() {
  return new EventEmitter();
}
