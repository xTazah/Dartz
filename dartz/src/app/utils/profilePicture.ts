/**
 * Longest inline (data:image/*) picture that may be stored or sent to the game
 * server; mirrors ProfileInputValidator. The string travels with every lobby
 * update and the hub drops messages over 32 KB.
 */
export const MAX_INLINE_PICTURE_LENGTH = 20_000;

export function isInlinePicture(value: string): boolean {
  return /^data:image\//i.test(value.trim());
}

export function isOversizedInlinePicture(value: string | null | undefined): boolean {
  return !!value && isInlinePicture(value) && value.trim().length > MAX_INLINE_PICTURE_LENGTH;
}

/** What a hub call may carry: an oversized inline picture would block joining a lobby. */
export function hubPicture(value: string | null | undefined): string | null {
  return !value || isOversizedInlinePicture(value) ? null : value;
}
