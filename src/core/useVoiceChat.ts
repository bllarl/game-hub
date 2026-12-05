import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { syncedNow } from './clock';
import { db, getApiAuthHeaders } from './firebase';
import type { Room, VoicePeerState, VoiceSignalPayload } from './types';

const DEFAULT_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 6,
};

async function fetchRtcConfig(): Promise<RTCConfiguration> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const headers = await getApiAuthHeaders();
    const res = await fetch('/api/turn-credentials', {
      method: 'POST',
      headers,
      body: '{}',
      signal: controller.signal,
    });
    if (!res.ok) return DEFAULT_RTC_CONFIG;
    const data = (await res.json()) as { iceServers?: RTCIceServer[] };
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return {
        iceServers: data.iceServers,
        iceCandidatePoolSize: 6,
      };
    }
    return DEFAULT_RTC_CONFIG;
  } catch {
    return DEFAULT_RTC_CONFIG;
  } finally {
    window.clearTimeout(timer);
  }
}

const MAX_AUTO_RETRIES = 2;
const DISCONNECTED_GRACE_MS = 5500;
const STALE_PEER_MS = 45000;

interface PeerSession {
  pc: RTCPeerConnection;
  remoteUid: string;
  sessionId: string;
  baseSessionId: string;
  amCaller: boolean;
  closed: boolean;
  localDescPublished: boolean;
  remoteDescApplying: boolean;
  remoteDescApplied: boolean;
  localCandidates: string[];
  flushTimer: number | null;
  disconnectTimer: number | null;
  seenRemoteCandidates: Set<string>;
  pendingRemoteCandidates: RTCIceCandidateInit[];
  audioEl: HTMLAudioElement;
  needsAudioUnlock: boolean;
}

interface AnalyserEntry {
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  streamId: string;
}

interface ScreenWakeLockSentinel {
  release: () => Promise<void>;
}

type PeerSessionMap = Map<string, PeerSession>;
type AnalyserMap = Map<string, AnalyserEntry>;

function getPairKey(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function useVoiceChat(room: Room | null, uid: string | null) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [cgnatWarning, setCgnatWarning] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speakingUids, setSpeakingUids] = useState<Record<string, boolean>>({});
  const [retryTick, setRetryTick] = useState(0);

  const inVoiceRef = useRef(false);
  const isMutedRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<PeerSessionMap>(new Map());
  const retryCountsRef = useRef<Map<string, number>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<AnalyserMap>(new Map());
  const wakeLockRef = useRef<ScreenWakeLockSentinel | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  const myJoinedAtRef = useRef<number>(0);
  const rtcConfigRef = useRef<RTCConfiguration>(DEFAULT_RTC_CONFIG);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const detachAudioAnalyser = useCallback((peerUid: string) => {
    const existing = analysersRef.current.get(peerUid);
    if (!existing) return;
    try {
      existing.source.disconnect();
      existing.analyser.disconnect();
    } catch {
      // ignore
    }
    analysersRef.current.delete(peerUid);
  }, []);

  const attachAudioAnalyser = useCallback(
    (peerUid: string, stream: MediaStream) => {
      try {
        const existing = analysersRef.current.get(peerUid);
        if (existing && existing.streamId === stream.id) return;

        detachAudioAnalyser(peerUid);
        const ctx = ensureAudioContext();
        if (!ctx) return;

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analysersRef.current.set(peerUid, {
          source,
          analyser,
          streamId: stream.id,
        });
      } catch {
        // Ses analizörü desteklenmiyorsa sessizce geç
      }
    },
    [detachAudioAnalyser, ensureAudioContext]
  );

  const recalculateHealthFlags = useCallback(() => {
    let hasFailed = false;
    let hasBlockedAudio = false;
    peersRef.current.forEach((session) => {
      if (session.closed) return;
      if (
        session.pc.iceConnectionState === 'failed' ||
        session.pc.connectionState === 'failed'
      ) {
        hasFailed = true;
      }
      if (session.needsAudioUnlock) {
        hasBlockedAudio = true;
      }
    });
    setCgnatWarning(hasFailed);
    setAudioBlocked(hasBlockedAudio);
  }, []);

  const unlockAudio = useCallback(async () => {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    const attempts: Promise<void>[] = [];
    peersRef.current.forEach((session) => {
      if (session.closed || !session.audioEl.srcObject) return;
      const p = session.audioEl
        .play()
        .then(() => {
          session.needsAudioUnlock = false;
        })
        .catch(() => {
          session.needsAudioUnlock = true;
        });
      attempts.push(p);
    });

    await Promise.all(attempts);
    recalculateHealthFlags();
  }, [ensureAudioContext, recalculateHealthFlags]);

  const closeSinglePeer = useCallback(
    (remoteUid: string) => {
      const existing = peersRef.current.get(remoteUid);
      if (existing) {
        existing.closed = true;
        if (existing.flushTimer !== null) {
          window.clearTimeout(existing.flushTimer);
          existing.flushTimer = null;
        }
        if (existing.disconnectTimer !== null) {
          window.clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = null;
        }
        try {
          existing.pc.ontrack = null;
          existing.pc.onicecandidate = null;
          existing.pc.oniceconnectionstatechange = null;
          existing.pc.onconnectionstatechange = null;
          existing.pc.close();
        } catch {
          // ignore
        }
        try {
          existing.audioEl.pause();
          existing.audioEl.srcObject = null;
          existing.audioEl.remove();
        } catch {
          // ignore
        }
        peersRef.current.delete(remoteUid);
      }
      detachAudioAnalyser(remoteUid);
      recalculateHealthFlags();
    },
    [detachAudioAnalyser, recalculateHealthFlags]
  );

  const cleanupLocalResources = useCallback(() => {
    inVoiceRef.current = false;
    isMutedRef.current = false;
    myJoinedAtRef.current = 0;
    setInVoice(false);
    setIsMuted(false);
    setCgnatWarning(false);
    setAudioBlocked(false);
    setSpeakingUids({});

    for (const remoteUid of Array.from(peersRef.current.keys())) {
      closeSinglePeer(remoteUid);
    }
    peersRef.current.clear();
    retryCountsRef.current.clear();

    for (const peerUid of Array.from(analysersRef.current.keys())) {
      detachAudioAnalyser(peerUid);
    }
    analysersRef.current.clear();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      localStreamRef.current = null;
    }

    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, [closeSinglePeer, detachAudioAnalyser]);

  // Tarayıcı autoplay engeli oluştuysa ilk kullanıcı dokunuşunda tüm sesleri otomatik aç
  useEffect(() => {
    if (!inVoice || !audioBlocked) return;

    const handleGesture = () => {
      void unlockAudio();
    };

    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [inVoice, audioBlocked, unlockAudio]);

  // Konuşma seviyesi (yeşil avatar halkası) ölçüm döngüsü
  useEffect(() => {
    if (!inVoice) return;

    const dataArray = new Uint8Array(64);
    const interval = window.setInterval(() => {
      const nextSpeaking: Record<string, boolean> = {};

      analysersRef.current.forEach((entry, peerUid) => {
        if (peerUid === uid && isMutedRef.current) {
          nextSpeaking[peerUid] = false;
          return;
        }
        entry.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        nextSpeaking[peerUid] = avg > 18;
      });

      setSpeakingUids((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(nextSpeaking);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => prev[k] === nextSpeaking[k])
        ) {
          return prev;
        }
        return nextSpeaking;
      });
    }, 180);

    return () => window.clearInterval(interval);
  }, [inVoice, uid]);

  // Sese katıl
  const joinVoice = useCallback(async () => {
    if (!room || !uid || inVoiceRef.current || joining) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('Tarayıcın mikrofon erişimini desteklemiyor.');
      return;
    }

    setJoining(true);
    setVoiceError(null);
    setCgnatWarning(false);
    setAudioBlocked(false);

    // Kullanıcı tıklaması esnasında AudioContext'i uyandır (iOS/Safari kilidini önler)
    ensureAudioContext();

    try {
      const [stream, resolvedRtcConfig] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        }),
        fetchRtcConfig(),
      ]);

      rtcConfigRef.current = resolvedRtcConfig;
      const joinedAt = Date.now();
      localStreamRef.current = stream;
      isMutedRef.current = false;
      roomCodeRef.current = room.roomCode;
      myJoinedAtRef.current = joinedAt;

      attachAudioAnalyser(uid, stream);

      // Mobil ekranın kapanıp sesi kesmesini önle
      try {
        const nav = navigator as unknown as {
          wakeLock?: { request: (type: 'screen') => Promise<ScreenWakeLockSentinel> };
        };
        if (nav.wakeLock) {
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // WakeLock desteklenmiyorsa geç
      }

      const peerEntry: VoicePeerState = {
        uid,
        joinedAt,
        muted: false,
      };

      // Önce Firestore'a joinedAt ile kaydol, sonra sinyalizasyonu aç (çift offer çakışmasını önler)
      await updateDoc(doc(db, 'rooms', room.roomCode), {
        [`voicePeers.${uid}`]: peerEntry,
      });

      inVoiceRef.current = true;
      setInVoice(true);
      setIsMuted(false);
    } catch (err) {
      cleanupLocalResources();
      const name = (err as Error)?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setVoiceError('Mikrofon izni reddedildi. Tarayıcı ayarlarından izin ver.');
      } else {
        setVoiceError('Mikrofon başlatılamadı.');
      }
    } finally {
      setJoining(false);
    }
  }, [room, uid, joining, attachAudioAnalyser, cleanupLocalResources, ensureAudioContext]);

  // Sesten ayrıl
  const leaveVoice = useCallback(async () => {
    const activeCode = room?.roomCode || roomCodeRef.current;
    const activePairKeys = new Set<string>();

    if (uid) {
      for (const remoteUid of peersRef.current.keys()) {
        activePairKeys.add(getPairKey(uid, remoteUid));
      }
      // Sinyal tablosunda kalan eski çift anahtarlarını da temizle
      Object.keys(room?.voiceSignals || {}).forEach((pairKey) => {
        if (pairKey.startsWith(`${uid}_`) || pairKey.endsWith(`_${uid}`)) {
          activePairKeys.add(pairKey);
        }
      });
    }

    cleanupLocalResources();
    setVoiceError(null);

    if (activeCode && uid) {
      try {
        const updates: Record<string, unknown> = {
          [`voicePeers.${uid}`]: deleteField(),
        };
        activePairKeys.forEach((pairKey) => {
          updates[`voiceSignals.${pairKey}`] = deleteField();
        });
        await updateDoc(doc(db, 'rooms', activeCode), updates);
      } catch {
        // Oda zaten silindiyse geç
      }
    }
  }, [room?.roomCode, room?.voiceSignals, uid, cleanupLocalResources]);

  // Mikrofonu kapat / aç (Mute)
  const toggleMute = useCallback(async () => {
    if (!inVoiceRef.current || !localStreamRef.current || !room || !uid) return;

    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });

    try {
      await updateDoc(doc(db, 'rooms', room.roomCode), {
        [`voicePeers.${uid}.muted`]: nextMuted,
      });
    } catch {
      // ignore
    }
  }, [room, uid]);

  // Odadan çıkılırsa veya oda değişirse ses kaynaklarını otomatik kapat
  useEffect(() => {
    if (!room || !uid) {
      if (inVoiceRef.current) {
        cleanupLocalResources();
      }
      roomCodeRef.current = null;
      return;
    }

    if (roomCodeRef.current && roomCodeRef.current !== room.roomCode) {
      cleanupLocalResources();
      roomCodeRef.current = room.roomCode;
    }
  }, [room?.roomCode, uid, cleanupLocalResources]);

  // Bileşen unmount olurken veya sayfa kapanırken temizle
  useEffect(() => {
    const handlePageHide = () => {
      if (inVoiceRef.current) {
        cleanupLocalResources();
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      cleanupLocalResources();
    };
  }, [cleanupLocalResources]);

  // WebRTC P2P Mesh Eşleşme ve Sinyalizasyon Döngüsü (3+ kişi için deterministik + ICE kuyruklu)
  useEffect(() => {
    if (!inVoice || !room || !uid || !localStreamRef.current) return;

    const roomCode = room.roomCode;
    const roomRef = doc(db, 'rooms', roomCode);
    const voicePeers = room.voicePeers || {};
    const voiceSignals = room.voiceSignals || {};
    const myPeerJoinedAt = voicePeers[uid]?.joinedAt || myJoinedAtRef.current;
    if (!myPeerJoinedAt) return;

    const nowMs = syncedNow();
    const activeRemoteUids = Object.keys(voicePeers).filter((peerUid) => {
      if (peerUid === uid) return false;
      const member = room.players?.[peerUid] || room.spectators?.[peerUid];
      if (!member) return false;
      // Uzun süredir nabız göndermeyen (sekmeyi kapatmış) hayalet eşleri mesh'ten düşür
      if (typeof member.lastSeen === 'number' && nowMs - member.lastSeen > STALE_PEER_MS) {
        return false;
      }
      return Boolean(voicePeers[peerUid]?.joinedAt);
    });
    const activeRemoteSet = new Set(activeRemoteUids);

    // Sesten çıkan veya odadan ayrılan kişilerin bağlantısını kapat
    for (const existingUid of Array.from(peersRef.current.keys())) {
      if (!activeRemoteSet.has(existingUid)) {
        retryCountsRef.current.delete(existingUid);
        closeSinglePeer(existingUid);
      }
    }

    const drainRemoteCandidates = (session: PeerSession) => {
      if (session.closed || !session.remoteDescApplied) return;
      while (session.pendingRemoteCandidates.length > 0) {
        const nextInit = session.pendingRemoteCandidates.shift();
        if (!nextInit) continue;
        session.pc.addIceCandidate(new RTCIceCandidate(nextInit)).catch(() => {});
      }
    };

    const enqueueRemoteCandidates = (
      session: PeerSession,
      candidates: string[] | undefined
    ) => {
      if (session.closed || !Array.isArray(candidates) || candidates.length === 0) return;

      for (const candStr of candidates) {
        if (!candStr || session.seenRemoteCandidates.has(candStr)) continue;
        session.seenRemoteCandidates.add(candStr);
        try {
          const candInit = JSON.parse(candStr) as RTCIceCandidateInit;
          if (session.remoteDescApplied) {
            session.pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
          } else {
            session.pendingRemoteCandidates.push(candInit);
          }
        } catch {
          // geçersiz candidate JSON'ı atla
        }
      }
    };

    const scheduleLocalCandidatesFlush = (
      session: PeerSession,
      pairKey: string,
      fieldName: 'offerCandidates' | 'answerCandidates'
    ) => {
      if (session.closed || !session.localDescPublished) return;
      if (session.localCandidates.length === 0) return;
      if (session.flushTimer !== null) {
        window.clearTimeout(session.flushTimer);
      }
      session.flushTimer = window.setTimeout(() => {
        session.flushTimer = null;
        if (session.closed || !session.localDescPublished) return;
        const snapshot = [...session.localCandidates];
        updateDoc(roomRef, {
          [`voiceSignals.${pairKey}.${fieldName}`]: snapshot,
          [`voiceSignals.${pairKey}.updatedAt`]: Date.now(),
        }).catch(() => {});
      }, 180);
    };

    const triggerCallerRecovery = (remoteUid: string, baseSessionId: string) => {
      const current = peersRef.current.get(remoteUid);
      if (!current || current.closed || !current.amCaller) return;
      if (current.baseSessionId !== baseSessionId) return;

      const usedRetries = retryCountsRef.current.get(baseSessionId) || 0;
      if (usedRetries >= MAX_AUTO_RETRIES) {
        recalculateHealthFlags();
        return;
      }

      retryCountsRef.current.set(baseSessionId, usedRetries + 1);
      closeSinglePeer(remoteUid);
      setRetryTick((t) => t + 1);
    };

    const createPeerSession = (
      remoteUid: string,
      sessionId: string,
      baseSessionId: string,
      amCaller: boolean,
      pairKey: string
    ): PeerSession => {
      closeSinglePeer(remoteUid);

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.muted = false;
      audioEl.volume = 1;
      audioEl.setAttribute('playsinline', 'true');
      audioEl.style.display = 'none';
      document.body.appendChild(audioEl);

      localStreamRef.current?.getTracks().forEach((track) => {
        if (localStreamRef.current) {
          pc.addTrack(track, localStreamRef.current);
        }
      });

      const session: PeerSession = {
        pc,
        remoteUid,
        sessionId,
        baseSessionId,
        amCaller,
        closed: false,
        localDescPublished: false,
        remoteDescApplying: false,
        remoteDescApplied: false,
        localCandidates: [],
        flushTimer: null,
        disconnectTimer: null,
        seenRemoteCandidates: new Set(),
        pendingRemoteCandidates: [],
        audioEl,
        needsAudioUnlock: false,
      };

      const candidateField = amCaller ? 'offerCandidates' : 'answerCandidates';

      pc.onicecandidate = (event) => {
        if (session.closed || !event.candidate) return;
        session.localCandidates.push(JSON.stringify(event.candidate.toJSON()));
        scheduleLocalCandidatesFlush(session, pairKey, candidateField);
      };

      pc.ontrack = (event) => {
        if (session.closed) return;
        const remoteStream =
          event.streams && event.streams[0]
            ? event.streams[0]
            : new MediaStream([event.track]);

        if (audioEl.srcObject !== remoteStream) {
          audioEl.srcObject = remoteStream;
        }
        attachAudioAnalyser(remoteUid, remoteStream);

        audioEl
          .play()
          .then(() => {
            if (!session.closed) {
              session.needsAudioUnlock = false;
              recalculateHealthFlags();
            }
          })
          .catch(() => {
            if (!session.closed) {
              session.needsAudioUnlock = true;
              recalculateHealthFlags();
            }
          });
      };

      const handleStateChange = () => {
        if (session.closed) return;
        const iceState = pc.iceConnectionState;
        const connState = pc.connectionState;

        if (iceState === 'connected' || iceState === 'completed' || connState === 'connected') {
          if (session.disconnectTimer !== null) {
            window.clearTimeout(session.disconnectTimer);
            session.disconnectTimer = null;
          }
          retryCountsRef.current.delete(baseSessionId);
          recalculateHealthFlags();
          return;
        }

        if (iceState === 'failed' || connState === 'failed') {
          if (session.disconnectTimer !== null) {
            window.clearTimeout(session.disconnectTimer);
            session.disconnectTimer = null;
          }
          if (amCaller) {
            triggerCallerRecovery(remoteUid, baseSessionId);
          } else {
            recalculateHealthFlags();
          }
          return;
        }

        if (iceState === 'disconnected' || connState === 'disconnected') {
          if (amCaller && session.disconnectTimer === null) {
            session.disconnectTimer = window.setTimeout(() => {
              session.disconnectTimer = null;
              if (
                !session.closed &&
                (pc.iceConnectionState === 'disconnected' ||
                  pc.iceConnectionState === 'failed' ||
                  pc.connectionState === 'disconnected' ||
                  pc.connectionState === 'failed')
              ) {
                triggerCallerRecovery(remoteUid, baseSessionId);
              }
            }, DISCONNECTED_GRACE_MS);
          }
        }

        recalculateHealthFlags();
      };

      pc.oniceconnectionstatechange = handleStateChange;
      pc.onconnectionstatechange = handleStateChange;

      peersRef.current.set(remoteUid, session);
      return session;
    };

    for (const remoteUid of activeRemoteUids) {
      const pairKey = getPairKey(uid, remoteUid);
      const signal: VoiceSignalPayload | undefined = voiceSignals[pairKey];
      // Deterministik Polite/Impolite eşleşme: UID'si alfabetik küçük olan daima Caller (offerer)
      const amCaller = uid < remoteUid;
      const remotePeerJoinedAt = voicePeers[remoteUid]?.joinedAt || 0;
      if (!remotePeerJoinedAt) continue;

      const callerJoinedAt = amCaller ? myPeerJoinedAt : remotePeerJoinedAt;
      const calleeJoinedAt = amCaller ? remotePeerJoinedAt : myPeerJoinedAt;
      const baseSessionId = `${callerJoinedAt}_${calleeJoinedAt}`;

      if (amCaller) {
        const retryCount = retryCountsRef.current.get(baseSessionId) || 0;
        const expectedSessionId =
          retryCount > 0 ? `${baseSessionId}_r${retryCount}` : baseSessionId;

        let session = peersRef.current.get(remoteUid);

        if (!session || session.sessionId !== expectedSessionId) {
          session = createPeerSession(
            remoteUid,
            expectedSessionId,
            baseSessionId,
            true,
            pairKey
          );

          const activeSession = session;
          activeSession.pc
            .createOffer({ offerToReceiveAudio: true })
            .then(async (offer) => {
              if (activeSession.closed) return;
              await activeSession.pc.setLocalDescription(offer);
              if (activeSession.closed) return;

              const initialCandidates = [...activeSession.localCandidates];
              const payload: VoiceSignalPayload = {
                sessionId: expectedSessionId,
                offer: { type: offer.type, sdp: offer.sdp || '' },
                offerCandidates: initialCandidates,
                answerCandidates: [],
                updatedAt: Date.now(),
              };

              await updateDoc(roomRef, {
                [`voiceSignals.${pairKey}`]: payload,
              });
              if (activeSession.closed) return;

              activeSession.localDescPublished = true;
              if (activeSession.localCandidates.length > initialCandidates.length) {
                scheduleLocalCandidatesFlush(activeSession, pairKey, 'offerCandidates');
              }
            })
            .catch(() => {});
        } else if (signal && signal.sessionId === expectedSessionId) {
          if (
            signal.answer &&
            !session.remoteDescApplied &&
            !session.remoteDescApplying
          ) {
            session.remoteDescApplying = true;
            const activeSession = session;
            activeSession.pc
              .setRemoteDescription(new RTCSessionDescription(signal.answer))
              .then(() => {
                if (activeSession.closed) return;
                activeSession.remoteDescApplied = true;
                activeSession.remoteDescApplying = false;
                drainRemoteCandidates(activeSession);
              })
              .catch(() => {
                activeSession.remoteDescApplying = false;
              });
          }

          enqueueRemoteCandidates(session, signal.answerCandidates);
        }
      } else {
        // Polite / Callee tarafı: Yalnızca güncel baseSessionId'ye ait offer'ı kabul et
        if (!signal || !signal.offer || !signal.sessionId) continue;
        const isCurrentSession =
          signal.sessionId === baseSessionId ||
          signal.sessionId.startsWith(`${baseSessionId}_r`);
        if (!isCurrentSession) continue;

        let session = peersRef.current.get(remoteUid);

        if (!session || session.sessionId !== signal.sessionId) {
          session = createPeerSession(
            remoteUid,
            signal.sessionId,
            baseSessionId,
            false,
            pairKey
          );

          const activeSession = session;
          activeSession.remoteDescApplying = true;
          enqueueRemoteCandidates(activeSession, signal.offerCandidates);

          activeSession.pc
            .setRemoteDescription(new RTCSessionDescription(signal.offer))
            .then(async () => {
              if (activeSession.closed) return;
              activeSession.remoteDescApplied = true;
              activeSession.remoteDescApplying = false;
              drainRemoteCandidates(activeSession);

              const answer = await activeSession.pc.createAnswer();
              if (activeSession.closed) return;
              await activeSession.pc.setLocalDescription(answer);
              if (activeSession.closed) return;

              const initialCandidates = [...activeSession.localCandidates];
              await updateDoc(roomRef, {
                [`voiceSignals.${pairKey}.answer`]: {
                  type: answer.type,
                  sdp: answer.sdp || '',
                },
                [`voiceSignals.${pairKey}.answerCandidates`]: initialCandidates,
                [`voiceSignals.${pairKey}.updatedAt`]: Date.now(),
              });
              if (activeSession.closed) return;

              activeSession.localDescPublished = true;
              if (activeSession.localCandidates.length > initialCandidates.length) {
                scheduleLocalCandidatesFlush(activeSession, pairKey, 'answerCandidates');
              }
            })
            .catch(() => {
              activeSession.remoteDescApplying = false;
            });
        } else {
          enqueueRemoteCandidates(session, signal.offerCandidates);
        }
      }
    }
  }, [
    inVoice,
    room?.roomCode,
    room?.voicePeers,
    room?.voiceSignals,
    room?.players,
    room?.spectators,
    uid,
    retryTick,
    closeSinglePeer,
    attachAudioAnalyser,
    recalculateHealthFlags,
  ]);

  const voicePeersMap = room?.voicePeers || {};
  const activeVoiceCount = Object.keys(voicePeersMap).filter((id) =>
    Boolean(room?.players?.[id] || room?.spectators?.[id])
  ).length;

  return {
    inVoice,
    isMuted,
    joining,
    voiceError,
    cgnatWarning,
    audioBlocked,
    speakingUids,
    voicePeersMap,
    activeVoiceCount,
    joinVoice,
    leaveVoice,
    toggleMute,
    unlockAudio,
    clearVoiceError: () => setVoiceError(null),
  };
}
