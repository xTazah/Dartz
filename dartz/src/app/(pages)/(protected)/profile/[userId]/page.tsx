"use client";

import { useEffect, useState } from 'react'
import { CalendarDaysIcon, TrophyIcon, UsersIcon, SparklesIcon } from '@heroicons/react/24/outline'
import {
  FlameIcon,
  TargetIcon,
  CircleUserRoundIcon as AvatarIcon,
} from "lucide-react";
import styles from "@/app/styles/profile.module.scss";
import ActivityGraph from '@/app/components/statistics/activityGraph';
import BoardHeatmap from '@/app/components/statistics/boardHeatmap';
import statisticsStyles from "@/app/styles/statistics.module.scss";
import { playerQuery, playerStatsQuery } from '@/app/services/backend/queries';
import { useQuery } from '@/app/services/backend/useQuery';
import { formatCount, formatMemberSince, formatNumber, formatPercent } from '../format';
import { toast } from 'sonner';
import { useFriendsStore } from '@/app/utils/globalStore';

interface Props {
  params: {
    userId: string
  }
}

export default function FriendProfilePage({ params }: Props) {
  const userId = parseInt(params.userId);
  const profile = useQuery(playerQuery(userId));
  const { data: stats, error: statsError } = useQuery(playerStatsQuery(userId));
  // Name and picture of a friend are known already; bio and join date follow with the profile.
  const friend = useFriendsStore((s) => s.friends?.find((f) => f.user!.id === userId)?.user);
  const user = profile.data ?? (profile.error ? undefined : friend);
  const [pictureBroken, setPictureBroken] = useState(false);

  useEffect(() => {
    if (profile.error) toast.error("Failed to load profile");
  }, [profile.error]);

  const hasUser = !!user;
  const hasNoStats = stats === null;
  useEffect(() => {
    if (!hasUser) return;
    if (hasNoStats) toast.error("No statistics available for this user");
    else if (statsError) toast.error("Failed to load statistics");
  }, [hasUser, hasNoStats, statsError]);

  if (!user && profile.loading) {
    return (
      <div className={statisticsStyles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>Profile</h1>
          <p className={statisticsStyles.subtitle}>Loading profile data…</p>
        </div>
        <div className={statisticsStyles.grid}>
          {[1, 2, 3, 4].map((i) => <div key={i} className={statisticsStyles.skeleton} />)}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center text-[var(--font-color-muted)]">
          <p>{profile.error ? "Failed to load user profile" : "User profile not found."}</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      {/* Header */}
      <div className={styles.header}>
        <h1 className={styles.title}>Profile</h1>
      </div>

      {/* Main Dashboard Grid */}
      <div className={statisticsStyles.grid}>
        
        {/* Profile Card - Full Width */}
        <div className={`${statisticsStyles.card}` +" min-[701px]:row-span-2 min-[701px]:max-lg:col-span-2 flex flex-col gap-5"}>
          <div className={statisticsStyles.cardLabel}><AvatarIcon className="w-4 h-4" /> Profile</div>
          
          {/* Avatar Section */}
          <div className={styles.avatarSection}>
            <div className={styles.avatarContainer}>
              {user.profilePicture && !pictureBroken ? (
                <img src={user.profilePicture} alt={`${user.username}'s profile picture`} className={styles.avatarImage} onError={() => setPictureBroken(true)} />
              ) : (
                <div className={styles.avatarLetter} aria-hidden="true">
                  {user.username?.charAt(0) || "?"}
                </div>
              )}
            </div>
          </div>

          {/* User Info */}
          <div className={styles.userInfoSection}>
            <h2 className={styles.username}>{user.username}</h2>
            <p className={styles.bio}>{profile.data ? user.bio || "No bio yet." : "…"}</p>
            <span className={styles.bio}>Member since: {profile.data ? formatMemberSince(user.memberSince) : "…"}</span>
          </div>
        </div>

        <div className={statisticsStyles.grid +" min-[701px]:row-span-2 min-[701px]:max-lg:col-span-2 flex flex-col gap-5"}>
          <div className={statisticsStyles.fullWidthCard }>
            <div className={styles.scoreWrapper}>
              <div className={styles.score}>180s</div>
              <div className={styles.scoreAmount}>{formatCount(stats?.count180s)} Times</div>
            </div>
          </div>
          <div className={statisticsStyles.fullWidthCard }>
            <div className={styles.scoreWrapper}>
              <div className={styles.score}>140+</div>
              <div className={styles.scoreAmount}>{formatCount(stats?.count140Plus)} Times</div>
            </div>
          </div>        
          <div className={statisticsStyles.fullWidthCard }>
            <div className={styles.scoreWrapper}>
              <div className={styles.score}>100+</div>
              <div className={styles.scoreAmount}>{formatCount(stats?.count100Plus)} Times</div>
            </div>
          </div>
        </div>

        {/* Stats Summary Cards */}
        <div className={statisticsStyles.fullWidthCard }>
          <div className={statisticsStyles.cardLabel}><CalendarDaysIcon className="w-4 h-4" /> Activity Overview</div>
          <ActivityGraph userId={userId} />
        </div>

        <div className={statisticsStyles.fullWidthCard}>
          <div className={statisticsStyles.cardLabel}><TargetIcon className="w-4 h-4" /> Board Heatmap</div>
          <BoardHeatmap userId={userId} />
        </div>

          {/* Win Rate Card */}
          <div className={statisticsStyles.card}>
            <div className={statisticsStyles.cardLabel}><FlameIcon className="w-4 h-4" /> Statistics</div>
            <div className={statisticsStyles.numberItem}>
              <span className={statisticsStyles.numberLabel}>Win Rate</span>
              <span className={statisticsStyles.numberValue}>{formatPercent(stats?.winRate)}</span>
            </div>
            <div className={statisticsStyles.numberItem}>
              <span className={statisticsStyles.numberLabel}>Total Games</span>
              <span className={statisticsStyles.numberValue}>{formatCount(stats?.totalMatches)}</span>
            </div>
            <div className={statisticsStyles.numberItem}>
              <span className={statisticsStyles.numberLabel}>Wins</span>
              <span className={statisticsStyles.numberValue}>{formatCount(stats?.totalWins)}</span>
            </div>
          </div>

          {/* Records Card */}
          <div className={statisticsStyles.card}>
            <div className={statisticsStyles.cardLabel}><TrophyIcon className="w-4 h-4" /> Records</div>
            <div className={statisticsStyles.recordRow}>
              <div className={statisticsStyles.recordIcon}><SparklesIcon className="w-4 h-4" /></div>
              <div className={statisticsStyles.recordInfo}>
                <span className={statisticsStyles.recordLabel}>Best Leg</span>
                <span className={statisticsStyles.recordValue}>{stats?.bestLegDarts != null ? `${stats.bestLegDarts} darts` : "—"}</span>
              </div>
            </div>
            <div className={statisticsStyles.recordRow}>
              <div className={statisticsStyles.recordIcon}><UsersIcon className="w-4 h-4" /></div>
              <div className={statisticsStyles.recordInfo}>
                <span className={statisticsStyles.recordLabel}>Average</span>
                <span className={statisticsStyles.recordValue}>{formatNumber(stats?.overallAverage)}</span>
              </div>
            </div>
          </div>

      </div>
    </div>
  )
}
