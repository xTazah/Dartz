import { useContext, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Lobby } from "@/app/utils/types";
import { UserContext } from "../userProvider/userProvider";
import { inviteFriend, inviteTargetOf } from "./inviteFriend";

/**
 * `/lobby?mode=x01&invite=<userId>`: once the lobby exists, invite that user
 * exactly once and drop the parameter. The id is held in a ref because the
 * page rewrites the URL itself after creating the lobby.
 */
export function useInviteFromUrl(lobby: Lobby | null) {
  const searchParams = useSearchParams();
  const { user } = useContext(UserContext)!;
  const pending = useRef<number | null>(null);

  useEffect(() => {
    const id = Number(searchParams.get("invite"));
    if (Number.isInteger(id) && id > 0) pending.current = id;
  }, [searchParams]);

  useEffect(() => {
    const friendId = pending.current;
    if (friendId === null || !lobby || !user) return;
    pending.current = null; // consumed before any await, so re-runs do nothing

    const url = new URL(window.location.href);
    if (url.searchParams.has("invite")) {
      url.searchParams.delete("invite");
      history.replaceState(null, "", url.pathname + url.search);
    }
    void inviteFriend(inviteTargetOf(lobby), friendId, user);
  }, [lobby, user]);
}
