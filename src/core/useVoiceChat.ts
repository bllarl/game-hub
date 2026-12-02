import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { Room, VoicePeerState, VoiceSignalPayload } from './types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 4,
};

interface PeerSession {
  pc: RTCPeerConnection;
  sessionId: string;
  remoteDescSet: boolean;
  addedCandidates: Set<string>;
  audioEl: HTMLAudioElement;
}

interface ScreenWakeLockSentinel {
  release: () => Promise<void>;
}

type PeerSessionMap = Map<string, PeerSession>;
type AnalyserMap = Map<string, AnalyserNode>;

function getPairKey(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function useVoiceChat(room: Room | null, uid: string | null) {
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [cgnatWarning, setCgnatWarning] = useState(false);
  const [speakingUids, setSpeakingUids] = useState<Record<string, boolean>>({});

  const inVoiceRef = useRef(false);
  const isMutedRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<PeerSessionMap>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<AnalyserMap>(new Map());
  const wakeLockRef = useRef<ScreenWakeLockSentinel | null>(null);
  const roomCodeRef = useRef<string | null>(null);

  const attachAudioAnalyser = useCallback((peerUid: string, stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analysersRef.current.set(peerUid, analyser);
    } catch {
      // Ses analizörü desteklenmiyorsa sessizce geç
    }
  }, []);

  const closeSinglePeer = useCallback((remoteUid: string) => {
    const existing = peersRef.current.get(remoteUid);
    if (existing) {
      try {
        existing.pc.ontrack = null;
        existing.pc.onicecandidate = null;
        existing.pc.onconnectionstatechange = null;
        existing.pc.close();
      } catch {
        // ignore
      }
      try {
        existing.audioEl.srcObject = null;
        existing.audioEl.remove();
      } catch {
        // ignore
      }
      peersRef.current.delete(remoteUid);
    }
    analysersRef.current.delete(remoteUid);
  }, []);

  const cleanupLocalResources = useCallback(() => {
    inVoiceRef.current = false;
    isMutedRef.current = false;
    setInVoice(false);
    setIsMuted(false);
    setCgnatWarning(false);
    setSpeakingUids({});

    for (const remoteUid of Array.from(peersRef.current.keys())) {
      closeSinglePeer(remoteUid);
    }
    peersRef.current.clear();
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
  }, [closeSinglePeer]);

  // Konuşma seviyesi (yeşil avatar halkası) ölçüm döngüsü
  useEffect(() => {
    if (!inVoice) return;

    const dataArray = new Uint8Array(64);
    const interval = window.setInterval(() => {
      const nextSpeaking: Record<string, boolean> = {};

      analysersRef.current.forEach((analyser, peerUid) => {
        if (peerUid === uid && isMutedRef.current) {
          nextSpeaking[peerUid] = false;
          return;
        }
        analyser.getByteFrequencyData(dataArray);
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

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      inVoiceRef.current = true;
      isMutedRef.current = false;
      roomCodeRef.current = room.roomCode;

      setInVoice(true);
      setIsMuted(false);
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
        joinedAt: Date.now(),
        muted: false,
      };

      await updateDoc(doc(db, 'rooms', room.roomCode), {
        [`voicePeers.${uid}`]: peerEntry,
      });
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
  }, [room, uid, joining, attachAudioAnalyser, cleanupLocalResources]);

  // Sesten ayrıl
  const leaveVoice = useCallback(async () => {
    const activeCode = room?.roomCode || roomCodeRef.current;
    const activePairKeys: string[] = [];

    if (uid) {
      for (const remoteUid of peersRef.current.keys()) {
        activePairKeys.push(getPairKey(uid, remoteUid));
      }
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
  }, [room?.roomCode, uid, cleanupLocalResources]);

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

  // Bileşen unmount olurken temizle
  useEffect(() => {
    return () => {
      cleanupLocalResources();
    };
  }, [cleanupLocalResources]);

  // WebRTC P2P Eşleşme ve Sinyalizasyon Döngüsü
  useEffect(() => {
    if (!inVoice || !room || !uid || !localStreamRef.current) return;

    const roomCode = room.roomCode;
    const roomRef = doc(db, 'rooms', roomCode);
    const voicePeers = room.voicePeers || {};
    const voiceSignals = room.voiceSignals || {};

    const activeRemoteUids = Object.keys(voicePeers).filter(
      (peerUid) =>
        peerUid !== uid && Boolean(room.players?.[peerUid] || room.spectators?.[peerUid])
    );
    const activeRemoteSet = new Set(activeRemoteUids);

    // Sesten çıkan kişilerin bağlantısını kapat
    for (const existingUid of Array.from(peersRef.current.keys())) {
      if (!activeRemoteSet.has(existingUid)) {
        closeSinglePeer(existingUid);
      }
    }

    const recalculateCgnatWarning = () => {
      let hasFailed = false;
      peersRef.current.forEach((session) => {
        if (
          session.pc.iceConnectionState === 'failed' ||
          session.pc.connectionState === 'failed'
        ) {
          hasFailed = true;
        }
      });
      setCgnatWarning(hasFailed);
    };

    const createPeerSession = (remoteUid: string, sessionId: string): PeerSession => {
      closeSinglePeer(remoteUid);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const audioEl = document.createElement('audio');
      audioEl.autoplay = true;
      audioEl.setAttribute('playsinline', 'true');
      document.body.appendChild(audioEl);

      localStreamRef.current?.getTracks().forEach((track) => {
        if (localStreamRef.current) {
          pc.addTrack(track, localStreamRef.current);
        }
      });

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (remoteStream) {
          audioEl.srcObject = remoteStream;
          audioEl.play().catch(() => {});
          attachAudioAnalyser(remoteUid, remoteStream);
        }
      };

      pc.oniceconnectionstatechange = recalculateCgnatWarning;
      pc.onconnectionstatechange = recalculateCgnatWarning;

      const session: PeerSession = {
        pc,
        sessionId,
        remoteDescSet: false,
        addedCandidates: new Set(),
        audioEl,
      };
      peersRef.current.set(remoteUid, session);
      return session;
    };

    for (const remoteUid of activeRemoteUids) {
      const pairKey = getPairKey(uid, remoteUid);
      const signal: VoiceSignalPayload | undefined = voiceSignals[pairKey];
      const amCaller = uid < remoteUid;

      if (amCaller) {
        const myPeerJoinedAt = voicePeers[uid]?.joinedAt || 0;
        const remotePeerJoinedAt = voicePeers[remoteUid]?.joinedAt || 0;
        const expectedSessionId = `${myPeerJoinedAt}_${remotePeerJoinedAt}`;

        let session = peersRef.current.get(remoteUid);

        if (!session || session.sessionId !== expectedSessionId) {
          session = createPeerSession(remoteUid, expectedSessionId);
          const pendingCandidates: string[] = [];
          let flushTimer: number | undefined;

          session.pc.onicecandidate = (event) => {
            if (!event.candidate) return;
            pendingCandidates.push(JSON.stringify(event.candidate.toJSON()));
            if (flushTimer) window.clearTimeout(flushTimer);
            flushTimer = window.setTimeout(() => {
              const snapshot = [...pendingCandidates];
              updateDoc(roomRef, {
                [`voiceSignals.${pairKey}.offerCandidates`]: snapshot,
                [`voiceSignals.${pairKey}.updatedAt`]: Date.now(),
              }).catch(() => {});
            }, 250);
          };

          session.pc
            .createOffer()
            .then(async (offer) => {
              await session!.pc.setLocalDescription(offer);
              const payload: VoiceSignalPayload = {
                sessionId: expectedSessionId,
                offer: { type: offer.type, sdp: offer.sdp || '' },
                offerCandidates: [],
                answerCandidates: [],
                updatedAt: Date.now(),
              };
              await updateDoc(roomRef, {
                [`voiceSignals.${pairKey}`]: payload,
              });
            })
            .catch(() => {});
        } else if (signal && signal.sessionId === expectedSessionId) {
          if (signal.answer && !session.remoteDescSet) {
            session.remoteDescSet = true;
            session.pc
              .setRemoteDescription(new RTCSessionDescription(signal.answer))
              .catch(() => {});
          }

          if (session.remoteDescSet && Array.isArray(signal.answerCandidates)) {
            for (const candStr of signal.answerCandidates) {
              if (!session.addedCandidates.has(candStr)) {
                session.addedCandidates.add(candStr);
                try {
                  const candInit = JSON.parse(candStr) as RTCIceCandidateInit;
                  session.pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
                } catch {
                  // ignore
                }
              }
            }
          }
        }
      } else {
        // Callee tarafı: Caller'ın offer göndermesini bekle
        if (!signal || !signal.offer || !signal.sessionId) continue;

        let session = peersRef.current.get(remoteUid);

        if (!session || session.sessionId !== signal.sessionId) {
          session = createPeerSession(remoteUid, signal.sessionId);
          const pendingCandidates: string[] = [];
          let flushTimer: number | undefined;

          session.pc.onicecandidate = (event) => {
            if (!event.candidate) return;
            pendingCandidates.push(JSON.stringify(event.candidate.toJSON()));
            if (flushTimer) window.clearTimeout(flushTimer);
            flushTimer = window.setTimeout(() => {
              const snapshot = [...pendingCandidates];
              updateDoc(roomRef, {
                [`voiceSignals.${pairKey}.answerCandidates`]: snapshot,
                [`voiceSignals.${pairKey}.updatedAt`]: Date.now(),
              }).catch(() => {});
            }, 250);
          };

          session.pc
            .setRemoteDescription(new RTCSessionDescription(signal.offer))
            .then(async () => {
              session!.remoteDescSet = true;
              const answer = await session!.pc.createAnswer();
              await session!.pc.setLocalDescription(answer);

              await updateDoc(roomRef, {
                [`voiceSignals.${pairKey}.answer`]: {
                  type: answer.type,
                  sdp: answer.sdp || '',
                },
                [`voiceSignals.${pairKey}.updatedAt`]: Date.now(),
              });

              if (Array.isArray(signal.offerCandidates)) {
                for (const candStr of signal.offerCandidates) {
                  if (!session!.addedCandidates.has(candStr)) {
                    session!.addedCandidates.add(candStr);
                    try {
                      const candInit = JSON.parse(candStr) as RTCIceCandidateInit;
                      session!.pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
                    } catch {
                      // ignore
                    }
                  }
                }
              }
            })
            .catch(() => {});
        } else if (session.remoteDescSet && Array.isArray(signal.offerCandidates)) {
          for (const candStr of signal.offerCandidates) {
            if (!session.addedCandidates.has(candStr)) {
              session.addedCandidates.add(candStr);
              try {
                const candInit = JSON.parse(candStr) as RTCIceCandidateInit;
                session.pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
              } catch {
                // ignore
              }
            }
          }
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
    closeSinglePeer,
    attachAudioAnalyser,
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
    speakingUids,
    voicePeersMap,
    activeVoiceCount,
    joinVoice,
    leaveVoice,
    toggleMute,
    clearVoiceError: () => setVoiceError(null),
  };
}