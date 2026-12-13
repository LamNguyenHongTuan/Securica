'use client';

import { motion } from 'framer-motion';
import { Award, Clock, Crown, Play, RotateCcw, Trophy, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { QuickEmotesBar, type ReceivedEmote } from '@/components/emotes/QuickEmotesBar';
import { MinigameStage } from '@/components/games/MinigameStage';
import { useRoomRealtime } from '@/components/room/useRoomRealtime';
import { AppHeader } from '@/components/ui/AppHeader';
import { ChunkyButton } from '@/components/ui/ChunkyButton';
import { MascotDialogue } from '@/components/ui/MascotDialogue';
import { useSound } from '@/components/ui/SoundProvider';
import { BADGE_LABELS } from '@/lib/i18n/dictionary';
import { useLocale } from '@/lib/i18n/LocaleProvider';
import {
  PLATFORM_LIMITS,
  type BadgeId,
  type ClientRoundPayload,
  type MinigameSubmissionResponse,
  type RoomPlayerSummary,
  type RoomRealtimeEvent,
  type RoomSnapshot,
} from '@/types/game';

interface RoomExperienceProps {
  initialRoom: RoomSnapshot;
  currentUserId: string;
  currentUsername: string;
}

export function RoomExperience({
  initialRoom,
  currentUserId,
  currentUsername,
}: RoomExperienceProps) {
  const { locale, t, pickLines } = useLocale();
  const { playCue } = useSound();
  const router = useRouter();

  const [players, setPlayers] = useState<RoomPlayerSummary[]>(initialRoom.players);
  const [roomStatus, setRoomStatus] = useState<RoomSnapshot['status']>(initialRoom.status);
  const [recentEmotes, setRecentEmotes] = useState<ReceivedEmote[]>([]);
  const [matchId, setMatchId] = useState<string | null>(initialRoom.activeMatch?.matchId ?? null);
  const [activeRound, setActiveRound] = useState<ClientRoundPayload | null>(
    initialRoom.activeMatch?.round ?? null
  );
  const [roundExpiresAt, setRoundExpiresAt] = useState<string | null>(
    initialRoom.activeMatch?.roundExpiresAt ?? null
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    if (!initialRoom.activeMatch?.roundExpiresAt) return 0;
    return Math.max(
      0,
      Math.ceil((new Date(initialRoom.activeMatch.roundExpiresAt).getTime() - Date.now()) / 1000)
    );
  });
  const [submitting, setSubmitting] = useState(false);
  const [submittedRound, setSubmittedRound] = useState<number | null>(
    initialRoom.activeMatch?.submittedByCurrentUser
      ? initialRoom.activeMatch.currentRoundIndex
      : null
  );
  const [feedback, setFeedback] = useState<MinigameSubmissionResponse | null>(null);
  const [finalBadges, setFinalBadges] = useState<BadgeId[]>(initialRoom.finalBadges ?? []);
  const [liveBossHpPercent, setLiveBossHpPercent] = useState<number | undefined>(
    initialRoom.activeMatch?.bossHpPercent
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const roundStartMsRef = useRef<number>(Date.now());
  const advancedRoundsRef = useRef<Set<number>>(new Set());
  const fanfarePlayedRef = useRef<boolean>(initialRoom.status === 'COMPLETED');

  const hydrateFromSnapshot = useCallback(
    (room: RoomSnapshot) => {
      setPlayers(room.players);
      setRoomStatus(room.status);

      if (room.status === 'COMPLETED') {
        setActiveRound(null);
        setRoundExpiresAt(null);
        setFinalBadges(room.finalBadges ?? []);
        if (!fanfarePlayedRef.current) {
          fanfarePlayedRef.current = true;
          playCue('fanfare');
        }
        return;
      }

      if (room.activeMatch) {
        const active = room.activeMatch;
        setMatchId(active.matchId);
        setLiveBossHpPercent(active.bossHpPercent);
        setRoundExpiresAt(active.roundExpiresAt);

        setActiveRound((prev) => {
          if (prev === null && active.round === null) {
            return prev;
          }
          if (
            prev &&
            active.round &&
            prev.roundIndex === active.currentRoundIndex &&
            prev.minigameId === active.round.minigameId
          ) {
            return prev;
          }
          roundStartMsRef.current = Date.now();
          setFeedback(null);
          return active.round;
        });

        if (active.submittedByCurrentUser) {
          setSubmittedRound(active.currentRoundIndex);
        } else {
          setSubmittedRound((prev) =>
            prev !== null && prev !== active.currentRoundIndex ? null : prev
          );
        }
      }
    },
    [playCue]
  );

  const handleRealtimeEvent = useCallback(
    (event: RoomRealtimeEvent) => {
      switch (event.type) {
        case 'room_state':
          setPlayers(event.players);
          setRoomStatus(event.status);
          break;
        case 'emote':
          setRecentEmotes((prev) => [
            ...prev.slice(-8),
            {
              id: `${event.userId}-${event.sentAt}-${Math.random()}`,
              userId: event.userId,
              username: event.username,
              emoteId: event.emoteId,
              sentAt: event.sentAt,
            },
          ]);
          break;
        case 'round_start':
          setMatchId(event.matchId);
          setActiveRound(event.round);
          setRoundExpiresAt(event.roundExpiresAt);
          setRoomStatus('IN_PROGRESS');
          setSubmittedRound(null);
          setFeedback(null);
          fanfarePlayedRef.current = false;
          if (event.round.minigameId === 'cyber-boss-rush') {
            setLiveBossHpPercent(event.round.bossHpPercent);
          } else {
            setLiveBossHpPercent(undefined);
          }
          roundStartMsRef.current = Date.now();
          break;
        case 'score_update':
          setPlayers((prev) =>
            prev.map((p) => {
              const updated = event.leaderboard.find((item) => item.userId === p.userId);
              return updated ? { ...p, score: updated.score } : p;
            })
          );
          if (event.bossHpPercent !== undefined) {
            setLiveBossHpPercent(event.bossHpPercent);
          }
          break;
        case 'round_end':
          if (event.bossHpPercent !== undefined) {
            setLiveBossHpPercent(event.bossHpPercent);
          }
          break;
        case 'match_complete':
          setPlayers(event.leaderboard);
          setRoomStatus('COMPLETED');
          setActiveRound(null);
          setRoundExpiresAt(null);
          setFinalBadges(event.badgesByUser[currentUserId] ?? []);
          if (!fanfarePlayedRef.current) {
            fanfarePlayedRef.current = true;
            playCue('fanfare');
          }
          break;
      }
    },
    [currentUserId, playCue]
  );

  const { connected, presentUserIds, authForbidden } = useRoomRealtime({
    roomCode: initialRoom.code,
    currentUserId,
    currentUsername,
    onEvent: handleRealtimeEvent,
  });

  // Fallback polling every 2000ms when Realtime is disconnected (or in non-Realtime test envs)
  useEffect(() => {
    if (connected || authForbidden) {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/rooms/${initialRoom.code}`);
        if (!res.ok) return;
        const data = (await res.json()) as { room?: RoomSnapshot };
        if (data.room) {
          hydrateFromSnapshot(data.room);
        }
      } catch {
        // Ignore transient network hiccups.
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [connected, authForbidden, initialRoom.code, hydrateFromSnapshot]);

  // Round countdown timer
  useEffect(() => {
    if (!roundExpiresAt) {
      setSecondsLeft(0);
      return;
    }

    const updateTimer = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(roundExpiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(remaining);
    };
    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [roundExpiresAt]);

  // C-01: Server-authoritative round-timeout recovery (triggers once per roundIndex)
  const activeRoundIndex = activeRound?.roundIndex;
  useEffect(() => {
    if (roomStatus !== 'IN_PROGRESS' || !matchId || activeRoundIndex === undefined || !roundExpiresAt) {
      return;
    }
    if (secondsLeft > 0) {
      return;
    }

    const roundIdx = activeRoundIndex;
    if (advancedRoundsRef.current.has(roundIdx)) {
      return;
    }

    const delayMs = Math.max(200, new Date(roundExpiresAt).getTime() + 2200 - Date.now());
    const timeoutId = setTimeout(async () => {
      if (advancedRoundsRef.current.has(roundIdx)) {
        return;
      }
      advancedRoundsRef.current.add(roundIdx);

      try {
        await fetch(`/api/matches/${matchId}/advance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ matchId }),
        });

        if (!connected) {
          const res = await fetch(`/api/rooms/${initialRoom.code}`);
          if (res.ok) {
            const data = (await res.json()) as { room?: RoomSnapshot };
            if (data.room) {
              hydrateFromSnapshot(data.room);
            }
          }
        }
      } catch {
        // Retry allowed on next round/refresh if transient network error occurs.
      }
    }, delayMs);

    return () => clearTimeout(timeoutId);
  }, [
    roomStatus,
    matchId,
    activeRoundIndex,
    roundExpiresAt,
    secondsLeft,
    connected,
    initialRoom.code,
    hydrateFromSnapshot,
  ]);

  async function handleStartMatch() {
    setErrorMsg(null);
    advancedRoundsRef.current.clear();
    fanfarePlayedRef.current = false;

    try {
      const res = await fetch('/api/matches/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomCode: initialRoom.code }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(body.message ?? t.genericError);
        return;
      }
      const started = (await res.json()) as {
        matchId: string;
        round: ClientRoundPayload;
        roundExpiresAt: string;
      };
      setMatchId(started.matchId);
      setActiveRound(started.round);
      setRoundExpiresAt(started.roundExpiresAt);
      setRoomStatus('IN_PROGRESS');
      setSubmittedRound(null);
      setFeedback(null);
      setLiveBossHpPercent(
        started.round.minigameId === 'cyber-boss-rush' ? started.round.bossHpPercent : undefined
      );
      roundStartMsRef.current = Date.now();
    } catch {
      setErrorMsg(t.genericError);
    }
  }

  async function handleSubmitChoice(choiceId: string) {
    if (!matchId || !activeRound || submitting || submittedRound === activeRound.roundIndex) {
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    const clientElapsedMs = Math.max(0, Date.now() - roundStartMsRef.current);

    try {
      const res = await fetch(`/api/matches/${matchId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId,
          roundIndex: activeRound.roundIndex,
          minigameId: activeRound.minigameId,
          choice_id: choiceId,
          timingMetadata: { clientElapsedMs },
          locale,
        }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMsg(body.message ?? t.genericError);
        return;
      }

      const result = (await res.json()) as MinigameSubmissionResponse;
      setSubmittedRound(activeRound.roundIndex);
      setFeedback(result);
      playCue(result.isCorrect ? 'success' : 'oops');

      setPlayers((prev) =>
        prev.map((p) => (p.userId === currentUserId ? { ...p, score: result.totalPlayerScore } : p))
      );

      if (!connected) {
        const roomRes = await fetch(`/api/rooms/${initialRoom.code}`);
        if (roomRes.ok) {
          const roomData = (await roomRes.json()) as { room?: RoomSnapshot };
          if (roomData.room) {
            hydrateFromSnapshot(roomData.room);
          }
        }
      }
    } catch {
      setErrorMsg(t.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLeaveRoom() {
    await fetch(`/api/rooms/${initialRoom.code}`, { method: 'DELETE' });
    router.push('/lobby');
  }

  const isHost = players.some((p) => p.userId === currentUserId && p.isHost);
  const sortedLeaderboard = [...players].sort((a, b) => b.score - a.score);

  return (
    <div className="min-h-screen bg-sky-50">
      <AppHeader username={currentUsername} />

      <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
        {/* Room Banner */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-4 border-sky-200 bg-white p-4 shadow-sm">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-sky-600">
              {t.roomTitle}
            </p>
            <h1 className="text-3xl font-black tracking-widest text-sky-950" data-testid="room-code-display">
              #{initialRoom.code}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={[
                'inline-flex min-h-12 items-center gap-2 rounded-2xl border-2 px-3 text-sm font-extrabold',
                connected
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-800',
              ].join(' ')}
              data-testid="realtime-status"
            >
              <span className={`h-3 w-3 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-400'}`} />
              <span>{connected ? t.onlineStatus : t.offlineStatus}</span>
            </span>

            <ChunkyButton variant="rose" onClick={handleLeaveRoom} data-testid="leave-room-btn">
              {t.leaveRoomBtn}
            </ChunkyButton>
          </div>
        </section>

        {errorMsg ? (
          <div role="alert" className="rounded-2xl border-2 border-rose-300 bg-rose-50 px-4 py-3 font-bold text-rose-800">
            {errorMsg}
          </div>
        ) : null}

        {/* WAITING LOBBY */}
        {roomStatus === 'WAITING' ? (
          <section className="space-y-4 rounded-3xl border-4 border-sky-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-lg font-black text-sky-900">
              <Users className="h-6 w-6 text-sky-600" />
              <h2>{t.squadSlots}</h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: PLATFORM_LIMITS.MAX_PLAYERS_PER_ROOM }).map((_, idx) => {
                const player = players[idx];
                const isOnline = player
                  ? presentUserIds.includes(player.userId) || player.userId === currentUserId
                  : false;
                return (
                  <div
                    key={player?.userId ?? `empty-${idx}`}
                    data-testid={`player-slot-${idx}`}
                    className={[
                      'flex min-h-16 items-center justify-between rounded-2xl border-2 px-4 py-3',
                      player ? 'border-sky-300 bg-sky-50' : 'border-dashed border-slate-300 bg-slate-50',
                    ].join(' ')}
                  >
                    {player ? (
                      <>
                        <div className="flex items-center gap-2 font-extrabold text-slate-900">
                          <span
                            className={`h-3 w-3 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-slate-400'}`}
                          />
                          <span>{player.username}</span>
                        </div>
                        {player.isHost ? (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-amber-200 px-2.5 py-1 text-xs font-black text-amber-900">
                            <Crown className="h-3.5 w-3.5" />
                            {t.hostTag}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-sm font-bold text-slate-400">...</span>
                    )}
                  </div>
                );
              })}
            </div>

            {isHost ? (
              <ChunkyButton
                variant="emerald"
                onClick={handleStartMatch}
                data-testid="start-match-btn"
                className="w-full py-4 text-lg"
              >
                <Play className="h-6 w-6" />
                <span>{t.startMatchBtn}</span>
              </ChunkyButton>
            ) : (
              <p className="rounded-2xl bg-sky-50 p-3 text-center font-bold text-sky-900">
                {t.waitingForHost}
              </p>
            )}
          </section>
        ) : null}

        {/* IN_PROGRESS MINIGAME STAGE */}
        {roomStatus === 'IN_PROGRESS' && activeRound ? (
          <section className="space-y-4 rounded-3xl border-4 border-sky-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-2xl bg-sky-100 px-3 py-1.5 text-sm font-black text-sky-900">
                {t.roundLabel} {activeRound.roundIndex + 1}
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-100 px-3 py-1.5 text-sm font-black text-amber-900"
                data-testid="round-timer"
              >
                <Clock className="h-4 w-4" />
                <span>
                  {secondsLeft} {t.secondsLeft}
                </span>
              </span>
            </div>

            <MinigameStage
              round={activeRound}
              liveBossHpPercent={liveBossHpPercent}
              disabled={submitting || submittedRound === activeRound.roundIndex}
              onSubmitChoice={handleSubmitChoice}
            />

            {submitting ? (
              <p className="text-center font-extrabold text-sky-700">{t.submittingChoice}</p>
            ) : null}

            {feedback ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="space-y-2 rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-3"
                data-testid="round-feedback"
              >
                <MascotDialogue
                  lines={pickLines(feedback.feedbackLines)}
                  mood={feedback.isCorrect ? 'cheer' : 'alert'}
                  testId="feedback-mascot"
                />
                <p className="text-center text-sm font-extrabold text-emerald-900">
                  +{feedback.awardedScore} {t.pointsUnit} — {t.waitingOthers}
                </p>
              </motion.div>
            ) : null}
          </section>
        ) : null}

        {/* COMPLETED RESULTS & BADGES */}
        {roomStatus === 'COMPLETED' ? (
          <section
            className="space-y-5 rounded-3xl border-4 border-amber-300 bg-white p-6 shadow-md"
            data-testid="results-screen"
          >
            <div className="flex items-center justify-center gap-2 text-2xl font-black text-amber-700">
              <Trophy className="h-8 w-8" />
              <h2>{t.resultsTitle}</h2>
            </div>

            <div className="space-y-2">
              {sortedLeaderboard.map((player, index) => (
                <div
                  key={player.userId}
                  className="flex min-h-12 items-center justify-between rounded-2xl border-2 border-sky-200 bg-sky-50 px-4 py-2 font-extrabold"
                >
                  <span>
                    #{index + 1} {player.username}
                  </span>
                  <span className="text-sky-700">
                    {player.score} {t.pointsUnit}
                  </span>
                </div>
              ))}
            </div>

            {finalBadges.length > 0 ? (
              <div className="flex flex-wrap justify-center gap-2">
                {finalBadges.map((badgeId) => (
                  <span
                    key={badgeId}
                    className="inline-flex min-h-12 items-center gap-1.5 rounded-2xl border-2 border-amber-300 bg-amber-50 px-3 py-2 text-sm font-extrabold text-amber-900"
                  >
                    <Award className="h-4 w-4" />
                    <span>{BADGE_LABELS[badgeId]?.[locale] ?? badgeId}</span>
                  </span>
                ))}
              </div>
            ) : null}

            <div className="flex flex-col gap-3 sm:flex-row">
              <ChunkyButton
                variant="emerald"
                className="flex-1"
                onClick={() => router.push('/lobby')}
                data-testid="back-to-lobby-btn"
              >
                <RotateCcw className="h-5 w-5" />
                <span>{t.backToLobbyBtn}</span>
              </ChunkyButton>
            </div>
          </section>
        ) : null}

        {/* ALWAYS-ACTIVE 6 QUICK EMOTES BAR (ZERO FREE-TEXT CHAT) */}
        <QuickEmotesBar roomCode={initialRoom.code} recentEmotes={recentEmotes} />
      </main>
    </div>
  );
}
