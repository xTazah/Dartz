import type { Dispatch, SetStateAction } from "react";
import PlayerService from "@/app/services/backend/playerService";
import { isOversizedInlinePicture } from "./profilePicture";
import { shrinkInlinePicture } from "./shrinkPicture";
import type { User } from "./types";

/** One try per account and page load, whatever the outcome. */
const attempted = new Set<number>();

/**
 * Shrinks a picture saved before the size limit and stores it again. Runs in the
 * background, so failures are only logged.
 */
export async function shrinkStoredPicture(
  getUser: () => User,
  setUser: Dispatch<SetStateAction<User>>,
  shrink: (value: string) => Promise<string> = shrinkInlinePicture
): Promise<void> {
  const user = getUser();
  if (!user || attempted.has(user.id) || !isOversizedInlinePicture(user.profilePicture)) return;
  attempted.add(user.id);
  const { id, profilePicture: original } = user;
  try {
    const profilePicture = await shrink(original);
    // The request is authenticated by cookie: don't save if the account or picture changed meanwhile.
    const current = getUser();
    if (current?.id !== id || current.profilePicture !== original) return;
    await new PlayerService().updateUserProfile(id, current.username, profilePicture, current.bio);
    setUser((u) => (u?.id === id && u.profilePicture === original ? { ...u, profilePicture } : u));
  } catch (error) {
    console.warn("Could not shrink the profile picture", error);
  }
}
