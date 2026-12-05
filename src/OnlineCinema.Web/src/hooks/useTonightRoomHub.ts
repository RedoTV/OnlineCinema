import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as signalR from '@microsoft/signalr';
import type { RoomSelectionState, SelectionRoom } from '../types/cinema';

export interface FlappyRivalState {
  playerId: string;
  playerName: string;
  color: string;
  y: number;
  velocityY: number;
  distanceX: number;
  score: number;
  coins: number;
  alive: boolean;
  hasShield: boolean;
  slowMoActive: boolean;
  updatedAt: number;
}

export interface RoomPlayerPresence {
  playerId: string;
  playerName: string;
  color: string;
  bestRunScore: number;
}

const PLAYER_COLORS = ['#C83E2B', '#1D4ED8', '#0F766E', '#B45309', '#7E22CE'];

function getOrCreatePlayerId(): string {
  const key = 'rakurs_room_player_id';
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const next = Math.random().toString(36).slice(2, 10);
    window.sessionStorage.setItem(key, next);
    return next;
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
}

function pickColor(playerId: string): string {
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = (hash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  return PLAYER_COLORS[hash % PLAYER_COLORS.length];
}

export function useTonightRoomHub(code: string | undefined, playerName: string) {
  const playerId = useMemo(() => getOrCreatePlayerId(), []);
  const playerColor = useMemo(() => pickColor(playerId), [playerId]);
  const cleanName = playerName.trim() || 'Гость';

  const connectionRef = useRef<signalR.HubConnection | null>(null);
  const lastTelemetryAtRef = useRef(0);
  const codeRef = useRef(code);

  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState<RoomPlayerPresence[]>([]);
  const [rivalsMap, setRivalsMap] = useState<Record<string, FlappyRivalState>>({});
  const [selectionState, setSelectionState] = useState<RoomSelectionState | null>(null);
  const [roomSnapshot, setRoomSnapshot] = useState<SelectionRoom | null>(null);

  useEffect(() => {
    if (!code) return;

    const normalizedCode = code.trim().toLowerCase();
    const hub = new signalR.HubConnectionBuilder()
      .withUrl('/api/hubs/tonight')
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    connectionRef.current = hub;

    hub.on('PresenceUpdated', (players: RoomPlayerPresence[]) => {
      setPresence(players);
    });

    hub.on('SelectionStateUpdated', (state: RoomSelectionState) => {
      setSelectionState(state);
    });

    hub.on('RoomUpdated', (room: SelectionRoom) => {
      setRoomSnapshot(room);
      if (room.selectionState) {
        setSelectionState(room.selectionState);
      }
    });

    hub.on('RivalFlappyState', (rival: Omit<FlappyRivalState, 'updatedAt'>) => {
      if (rival.playerId === playerId) return;
      setRivalsMap((prev) => ({
        ...prev,
        [rival.playerId]: { ...rival, updatedAt: Date.now() },
      }));
    });

    hub.onreconnected(async () => {
      setConnected(true);
      try {
        await hub.invoke('JoinRoom', normalizedCode, playerId, cleanName, playerColor);
      } catch {
        // Ignore transient rejoin failure
      }
    });

    hub.onclose(() => setConnected(false));

    let cancelled = false;
    hub
      .start()
      .then(async () => {
        if (cancelled) return;
        setConnected(true);
        await hub.invoke('JoinRoom', normalizedCode, playerId, cleanName, playerColor);
      })
      .catch(() => {
        if (!cancelled) setConnected(false);
      });

    const pruneInterval = window.setInterval(() => {
      const cutoff = Date.now() - 8000;
      setRivalsMap((prev) => {
        const entries = Object.entries(prev).filter(([, r]) => r.updatedAt > cutoff);
        return entries.length === Object.keys(prev).length ? prev : Object.fromEntries(entries);
      });
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(pruneInterval);
      if (hub.state === signalR.HubConnectionState.Connected) {
        void hub.invoke('LeaveRoom', normalizedCode).catch(() => undefined);
      }
      void hub.stop();
      connectionRef.current = null;
      setConnected(false);
    };
    // Intentionally keep hub connection per room code; name updates are synced cleanly in effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, playerId, playerColor]);

  useEffect(() => {
    const hub = connectionRef.current;
    if (!code || !hub || hub.state !== signalR.HubConnectionState.Connected) return;
    void hub.invoke('JoinRoom', code.trim().toLowerCase(), playerId, cleanName, playerColor).catch(() => undefined);
  }, [code, cleanName, playerId, playerColor]);

  const sendFlappyState = useCallback(
    (payload: {
      y: number;
      velocityY: number;
      distanceX: number;
      score: number;
      coins: number;
      alive: boolean;
      hasShield: boolean;
      slowMoActive: boolean;
    }, force = false) => {
      const hub = connectionRef.current;
      const activeCode = codeRef.current;
      if (!activeCode || !hub || hub.state !== signalR.HubConnectionState.Connected) return;

      const now = performance.now();
      if (!force && now - lastTelemetryAtRef.current < 70) return;
      lastTelemetryAtRef.current = now;

      void hub
        .invoke('UpdateFlappyState', activeCode.trim().toLowerCase(), {
          playerId,
          playerName: cleanName,
          color: playerColor,
          ...payload,
        })
        .catch(() => undefined);
    },
    [playerId, cleanName, playerColor],
  );

  const notifyFlappyFinished = useCallback(
    (score: number) => {
      const hub = connectionRef.current;
      const activeCode = codeRef.current;
      if (!activeCode || !hub || hub.state !== signalR.HubConnectionState.Connected) return;
      void hub
        .invoke('FinishFlappyRun', activeCode.trim().toLowerCase(), playerId, cleanName, score)
        .catch(() => undefined);
    },
    [playerId, cleanName],
  );

  const rivals = useMemo(() => Object.values(rivalsMap), [rivalsMap]);

  return {
    playerId,
    playerColor,
    playerName: cleanName,
    connected,
    presence,
    rivals,
    selectionState,
    roomSnapshot,
    sendFlappyState,
    notifyFlappyFinished,
  };
}
