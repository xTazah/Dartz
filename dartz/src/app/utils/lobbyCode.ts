/**
 * What the user typed or pasted as a lobby code. Codes are upper-case letters
 * and digits (see IdGenerator), so spaces and case don't matter. Friends often
 * send the invite link instead; then only the code in it is used.
 */
export function parseLobbyCode(raw: string): string {
  const link = /[?&]id=([a-z0-9]+)/i.exec(raw);
  return (link?.[1] ?? raw).replace(/\s+/g, "").toUpperCase();
}
