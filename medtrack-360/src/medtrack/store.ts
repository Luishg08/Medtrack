import { create } from "zustand";
import { COMPONENTS, IO_GROUPS, type GroupId, type IoGroup } from "./inventory";
import { EMPTY_LIVE, type LiveState } from "./live/types";
import type { StreamStatus } from "./live/stream";
import type { DhtReading } from "./sim/dht11";
import {
  STAGES,
  type Room,
  type SimEvent,
  type SimStatus,
  type StageId,
  type StageStatus,
  type Validation,
} from "./sim/simulation";

export type EngineMode = "sim" | "live";

export interface Snapshot {
  status: SimStatus;
  stages: Record<StageId, StageStatus>;
  events: SimEvent[];
  ir: [number, number];
  countdown: number;
  buzzer: number;
  validation: Validation | null;
  temp: number | null;
  room: Room | null;
  pkgIndex: number;
  rfidSeen: boolean;
  delivered: [number, number];
  rejected: number;
  requested: number | null;
  dht: DhtReading | null;
  elapsed: number;
}

const pendingStages = Object.fromEntries(STAGES.map((s) => [s.id, "pending"])) as Record<
  StageId,
  StageStatus
>;

interface MedtrackUI {
  mode: EngineMode;
  streamStatus: StreamStatus;
  liveState: LiveState;
  selected: string | null;
  ioFilter: IoGroup | null;
  hidden: Record<GroupId, boolean>;
  focus: { id: string; n: number } | null;
  resetViewN: number;
  snapshot: Snapshot;
  setMode: (mode: EngineMode) => void;
  setStreamStatus: (status: StreamStatus) => void;
  setLiveState: (ls: LiveState) => void;
  select: (id: string | null, focus?: boolean) => void;
  toggleIoFilter: (group: IoGroup) => void;
  toggleGroup: (g: GroupId) => void;
  resetView: () => void;
  setSnapshot: (s: Snapshot) => void;
}

export const useMedtrack = create<MedtrackUI>((set) => ({
  mode: "sim",
  streamStatus: "idle",
  liveState: EMPTY_LIVE,
  selected: null,
  ioFilter: null,
  hidden: {
    estructura: false,
    banda: false,
    electronica: false,
    sensores: false,
    actuadores: false,
    cableado: false,
    interfaz: false,
    paquetes: false,
  },
  focus: null,
  resetViewN: 0,
  snapshot: {
    status: "idle",
    stages: pendingStages,
    events: [],
    ir: [0, 0],
    countdown: 0,
    buzzer: 0,
    validation: null,
    temp: null,
    room: null,
    pkgIndex: 0,
    rfidSeen: false,
    delivered: [0, 0],
    rejected: 0,
    requested: null,
    dht: null,
    elapsed: 0,
  },
  setMode: (mode) => set({ mode }),
  setStreamStatus: (streamStatus) => set({ streamStatus }),
  setLiveState: (liveState) => set({ liveState }),
  select: (id, focus = false) =>
    set((s) => ({
      selected: id,
      ioFilter: null,
      focus: focus && id ? { id, n: (s.focus?.n ?? 0) + 1 } : s.focus,
    })),
  toggleIoFilter: (group) =>
    set((s) => {
      const next = s.ioFilter === group ? null : group;
      if (!next) return { ioFilter: null };
      const nextHidden = { ...s.hidden };
      for (const id of IO_GROUPS[next].ids) {
        const comp = COMPONENTS.find((c) => c.id === id);
        if (comp) nextHidden[comp.group] = false;
      }
      return {
        ioFilter: next,
        selected: null,
        hidden: nextHidden,
        resetViewN: s.resetViewN + 1,
      };
    }),
  toggleGroup: (g) => set((s) => ({ hidden: { ...s.hidden, [g]: !s.hidden[g] } })),
  resetView: () => set((s) => ({ resetViewN: s.resetViewN + 1, selected: null, ioFilter: null })),
  setSnapshot: (snapshot) => set({ snapshot }),
}));
