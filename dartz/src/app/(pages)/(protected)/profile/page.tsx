"use client";

import { useContext, useRef, useState } from 'react'
import { PencilIcon, CheckIcon, CalendarDaysIcon, TrophyIcon, UsersIcon, SparklesIcon, PhotoIcon } from '@heroicons/react/24/outline'
import {
  FlameIcon,
  CircleUserRoundIcon as AvatarIcon,
  XIcon,
} from "lucide-react";
import styles from "@/app/styles/profile.module.scss";
import { UserContext } from '@/app/components/userProvider/userProvider';
import ActivityGraph from '@/app/components/statistics/activityGraph';
import statisticsStyles from "@/app/styles/statistics.module.scss";
import PlayerService, { getApiErrorMessage } from '@/app/services/backend/playerService';
import { formatCount, formatMemberSince, formatNumber, formatPercent, validateProfilePicture } from './format';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { playerStatsQuery } from '@/app/services/backend/queries';
import { useQuery } from '@/app/services/backend/useQuery';
import { isOversizedInlinePicture } from '@/app/utils/profilePicture';
import { fileToProfilePicture, shrinkInlinePicture } from '@/app/utils/shrinkPicture';

const BIO_MAX_LENGTH = 1000;

export default function ProfilePage() {
  const context = useContext(UserContext);
  const user = context?.user
  const [isEditing, setIsEditing] = useState(false)
  const [tempUsername, setTempUsername] = useState(user?.username || '')
  const [tempBio, setTempBio] = useState(user?.bio || '')
  const [tempProfilePicture, setTempProfilePicture] = useState(user?.profilePicture || '')
  // Everything else on this page is known already, so the numbers fill in when they arrive.
  const { data: stats } = useQuery(user?.id ? playerStatsQuery(user.id) : null);
  const [saving, setSaving] = useState(false);
  const [pictureBroken, setPictureBroken] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [processingError, setProcessingError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Only the latest picture change may apply its result.
  const pictureChange = useRef(0);

  // The server accepts an unchanged picture, even one saved before the size limit.
  const pictureError =
    processingError ??
    (tempProfilePicture === (user?.profilePicture || '') ? null : validateProfilePicture(tempProfilePicture));

  const changePicture = (value: string) => {
    pictureChange.current++;
    setTempProfilePicture(value);
    setPreviewBroken(false);
    setProcessing(false);
    setProcessingError(null);
  };

  const processPicture = async (work: () => Promise<string>, onError: (message: string) => void) => {
    const change = ++pictureChange.current;
    setProcessing(true);
    setProcessingError(null);
    try {
      const result = await work();
      if (change === pictureChange.current) changePicture(result);
    } catch (error) {
      if (change !== pictureChange.current) return;
      setProcessing(false);
      onError(error instanceof Error ? error.message : "Couldn't use that image.");
    }
  };

  const handlePictureInput = (value: string) => {
    changePicture(value);
    if (isOversizedInlinePicture(value)) {
      processPicture(() => shrinkInlinePicture(value), setProcessingError);
    }
  };

  // A rejected file leaves the previous picture in place, so it only needs a toast.
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // choosing the same file again should work
    if (file) processPicture(() => fileToProfilePicture(file), (message) => toast.error(message));
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center text-[var(--font-color-muted)]">
          <p>Please log in to view your profile.</p>
        </div>
      </div>
    )
  }
  const startEditing = () => {
    setTempUsername(user.username);
    setTempBio(user.bio || '');
    changePicture(user.profilePicture || '');
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setTempBio(user.bio || '');
    changePicture(user.profilePicture || '');
    setIsEditing(false);
  };

  const handleSave = async () => {
    if (!user?.id || pictureError || processing) return;

    setSaving(true);
    try {
      const picture = tempProfilePicture.trim();
      const service = new PlayerService();
      await service.updateUserProfile(user.id, user.username, picture, tempBio);

      if (context?.setUser) {
        context.setUser({
          ...user,
          bio: tempBio,
          profilePicture: picture,
        });
      }
      setPictureBroken(false);
      toast.success("Profile updated");
      setIsEditing(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to save profile"));
      console.error(error);
    } finally {
      setSaving(false);
    }
  };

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
          <div className={statisticsStyles.cardLabel}><AvatarIcon className="w-4 h-4" /> Your Profile</div>
          
          {/* Avatar Section */}
          <div className={styles.avatarSection}>
            <div className={styles.avatarContainer}>
              {(isEditing ? tempProfilePicture.trim() && !pictureError && !previewBroken : user.profilePicture && !pictureBroken) ? (
                <img
                  src={isEditing ? tempProfilePicture.trim() : user.profilePicture}
                  alt={`${user.username}'s profile picture`}
                  className={styles.avatarImage}
                  onError={() => (isEditing ? setPreviewBroken(true) : setPictureBroken(true))}
                />
              ) : (
                <div className={styles.avatarLetter} aria-hidden="true">
                  {user.username?.charAt(0).toUpperCase() || "?"}
                </div>
              )}
              {isEditing && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={styles.editAvatarBtn}
                      aria-label="Change profile picture"
                    >
                      <PencilIcon className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    sideOffset={8}
                    side="bottom"
                    align="center"
                    className="w-72 p-4 bg-[var(--component-background)] rounded-md shadow-lg outline outline-[var(--component-background-hover)]"
                  >
                    <div className="grid gap-3">
                      <label htmlFor="profile-picture-url" className="font-medium leading-none">
                        Profile picture link
                      </label>
                      <input
                        id="profile-picture-url"
                        type="url"
                        inputMode="url"
                        autoComplete="off"
                        value={tempProfilePicture}
                        onChange={(e) => handlePictureInput(e.target.value)}
                        placeholder="https://example.com/me.png"
                        aria-invalid={!!pictureError}
                        aria-describedby="profile-picture-help"
                        className="dz-input"
                      />
                      <p
                        id="profile-picture-help"
                        role={pictureError || previewBroken ? "alert" : undefined}
                        className={`text-sm ${pictureError || previewBroken ? "text-[var(--danger)]" : "text-[var(--font-color-muted)]"}`}
                      >
                        {processing
                          ? "Resizing the image…"
                          : pictureError
                          ? pictureError
                          : previewBroken
                          ? "Couldn't load an image from that link."
                          : tempProfilePicture.trim()
                          ? "The preview behind this box updates as you type."
                          : "Paste an https:// link or choose a file. Leave empty to use your initial."}
                      </p>
                      <input
                        ref={fileInput}
                        type="file"
                        accept="image/*"
                        onChange={handleFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInput.current?.click()}
                        disabled={processing}
                        className={`${styles.cancelBtn} justify-center`}
                      >
                        <PhotoIcon className="w-4 h-4" aria-hidden="true" /> Choose image file
                      </button>
                      {tempProfilePicture && (
                        <button
                          type="button"
                          className="text-sm underline text-left text-[var(--font-color-muted)]"
                          onClick={() => changePicture('')}
                        >
                          Remove picture
                        </button>
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>

          {/* User Info */}
          <div className={styles.userInfoSection}>
            {isEditing ? (
              <>
                <h2 className={styles.username}>{user.username}</h2>
                <label htmlFor="profile-bio" className={styles.bio}>Bio</label>
                <textarea
                  id="profile-bio"
                  value={tempBio}
                  onChange={(e) => setTempBio(e.target.value)}
                  className={styles.editTextarea}
                  placeholder="Tell others a bit about yourself…"
                  maxLength={BIO_MAX_LENGTH}
                  rows={3}
                />
                <span className={styles.joinedDate} aria-live="polite">
                  {tempBio.length}/{BIO_MAX_LENGTH}
                </span>
                {pictureError && (
                  <p role="alert" className="text-sm text-[var(--danger)]">
                    Profile picture: {pictureError}
                  </p>
                )}
                <div className={styles.editActions}>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || processing || !!pictureError}
                    className={styles.saveBtn}
                  >
                    <CheckIcon className="w-4 h-4" aria-hidden="true" /> {saving ? "Saving…" : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    disabled={saving}
                    className={styles.cancelBtn}
                  >
                    <XIcon className="w-4 h-4" aria-hidden="true" /> Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className={styles.username}>{user.username}</h2>
                <p className={styles.bio}>{user.bio || "No bio yet."}</p>
                <span className={styles.bio}>Member since: {formatMemberSince(user.memberSince)}</span>

                {/* Edit Button */}
                <button
                  type="button"
                  onClick={startEditing}
                  className={styles.editProfileBtn}
                >
                  <PencilIcon className="w-4 h-4" aria-hidden="true" /> Edit Profile
                </button>
              </>
            )}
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
          <ActivityGraph />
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