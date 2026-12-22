"use client";

import React, { useContext, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import styles from "../../styles/dashboard.module.scss";
import HistoryList from "../matchHistory/historyList";
import Image from "next/image";
import Statistics from "../statistics/statistics";
import { MODE_FAMILIES } from "@/app/utils/constants";
import type { ModeFamily } from "@/app/utils/constants";
import { PlayerStatsResponse } from "@/app/utils/types";
import MatchService from "@/app/services/backend/matchService";
import { UserContext } from "../userProvider/userProvider";
import { Button } from "@nextui-org/button";
import {
  ClipboardDocumentIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/solid";
import { Tooltip } from "@nextui-org/react";
import LobbyHandler from "@/app/handlers/lobbyHandler";
import { toast } from "sonner";

export default function Dashboard() {
  const router = useRouter();

  const context = useContext(UserContext);
  const { user } = context!;

  const [lobbyKey, setLobbyKey] = useState("");
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [isLobbyLoading, setIsLobbyLoading] = useState(false);
  const [dashStats, setDashStats] = useState<PlayerStatsResponse | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    const matchService = new MatchService();
    matchService
      .getPlayerStats(user.id)
      .then((res) => setDashStats(res.data))
      .catch((err) => console.error("Dashboard stats error:", err));
  }, [user?.id]);

  const navigateToLobby = (family: ModeFamily) => {
    router.push(`/lobby?mode=${family.id}`);
  };

  // Codes are generated as upper-case letters and digits (see IdGenerator), so
  // whitespace is never part of a code and case can safely be normalised.
  const normalizeCode = (raw: string) => raw.replace(/\s+/g, "").toUpperCase();

  const pasteCode = async () => {
    try {
      setLobbyKey(normalizeCode(await navigator.clipboard.readText()));
    } catch {
      toast.error("Could not read the clipboard. Paste the code manually.");
    }
    // Focus would otherwise stay on the Paste button, so Enter would paste again.
    codeInputRef.current?.focus();
  };

  const handleLobbyJoin = async () => {
    const code = normalizeCode(lobbyKey);
    if (code === "" || isLobbyLoading) return;
    setLobbyKey(code);
    setIsLobbyLoading(true);
    try {
      const exists = await LobbyHandler.getLobbyExists(code);
      if (!exists) {
        toast(
          <>
            <ExclamationTriangleIcon className="size-6" />
            <div>
              Lobby with code <span className="font-bold"> {code} </span>{" "}
              does not exist.
            </div>
          </>,
          {
            duration: 5000,
          }
        );
      } else {
        router.push(`/lobby?id=${encodeURIComponent(code)}`);
      }
    } catch {
      toast.error("Could not check the lobby code. Please try again.");
    } finally {
      setIsLobbyLoading(false);
    }
  };

  return (
    <div
      className={styles.dashboard + " grid grid-cols-2 lg:grid-cols-3 gap-8 [&>*]:min-w-0"}
    >
      <div
        className={
          styles.tile +
          " row-span-2 col-span-2 flex flex-col justify-center items-center " +
          styles.banner
        }
      >
        <Image
          className={styles.Logo}
          src="/images/DartsLogo.png"
          width={150}
          height={100}
          alt="Logo"
        />
        <div>
          <p className="text-[var(--secondary)] text-center mb-2">
            Enter or paste a
            <span className="font-bold"> custom lobby code </span>to join a
            lobby
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLobbyJoin();
            }}
          >
            <div className="relative">
              <input
                ref={codeInputRef}
                type="text"
                value={lobbyKey}
                onChange={(e) => setLobbyKey(normalizeCode(e.target.value))}
                placeholder="Code"
                aria-label="Lobby code"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="focus:outline font-bold outline-[var(--component-outline)] w-full p-2 min-h-[44px] rounded bg-[var(--component-background-hover)] text-[var(--font-color)] pr-12"
              />
              <Tooltip
                closeDelay={0}
                showArrow
                className="text-black"
                content="Paste"
              >
                <button
                  type="button"
                  aria-label="Paste"
                  onClick={pasteCode}
                  className="absolute top-1/2 right-1 -translate-y-1/2 flex items-center justify-center h-10 w-10 rounded text-[var(--secondary)] hover:text-[var(--primary)]"
                >
                  <ClipboardDocumentIcon aria-hidden="true" className="h-5 w-5" />
                </button>
              </Tooltip>
            </div>
            <Button
              type="submit"
              className="mt-4 w-full min-h-[44px] bg-[var(--primary)]"
              isDisabled={lobbyKey === ""}
              isLoading={isLobbyLoading}
              color="primary"
            >
              Join Lobby
            </Button>
          </form>
        </div>
      </div>
      <div
        className={"row-span-2 col-span-2 lg:col-span-1 flex flex-col gap-5"}
      >
        <div className={styles.tile + " flex justify-around " + styles.score}>
          <div>180s</div>
          <div className={styles.scoreAmount}>{dashStats?.count180s ?? "—"} Times</div>
        </div>
        <div className={styles.tile + " flex justify-around " + styles.score}>
          <div>140 +</div>
          <div className={styles.scoreAmount}>{dashStats?.count140Plus ?? "—"} Times</div>
        </div>
        <div className={styles.tile + " flex justify-around " + styles.score}>
          <div>100 +</div>
          <div className={styles.scoreAmount}>{dashStats?.count100Plus ?? "—"} Times</div>
        </div>
      </div>
      <div className={"col-span-2 " + styles.title}>Create Lobby</div>
      <div className={"hidden lg:block col-span-1 " + styles.title}>
        Your Statistics
      </div>
      <div className={"col-span-2 grid grid-cols-3 gap-3 md:gap-4 lg:gap-8"}>
        {MODE_FAMILIES.map((family) => (
          <button
            type="button"
            key={family.id}
            aria-label={`Create ${family.name} lobby`}
            title={family.description}
            className={`${styles.tile} ${styles.modes} flex justify-center items-center flex-col`}
            onClick={() => navigateToLobby(family)}
          >
            <family.Icon aria-hidden="true" className="modeIcons" color="#6F7172" />
            <span className="text-center text-sm lg:text-md">{family.name}</span>
          </button>
        ))}
      </div>
      <div className={"block lg:hidden col-span-1 " + styles.title}>
        Your Statistics
      </div>
      <div className={styles.tile + " row-span-4 col-span-2 lg:col-span-1 "}>
        <Statistics />
      </div>
      <div className={"col-span-2 " + styles.title}>Match History</div>
      <div className={styles.tile + " row-span-2 col-span-2"}>
        <HistoryList playerId={user?.id} compact limit={5} />
      </div>
    </div>
  );
}
