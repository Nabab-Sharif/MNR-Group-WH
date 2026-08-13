import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export interface Entity {
  id: string;
  [k: string]: any;
}
export interface CollectionState {
  byId: Record<string, Entity>;
}

function makeCollection(name: string) {
  return createSlice({
    name,
    initialState: { byId: {} } as CollectionState,
    reducers: {
      hydrate(state, action: PayloadAction<Entity[]>) {
        state.byId = {};
        for (const r of action.payload) state.byId[r.id] = r;
      },
      upsertOne(state, action: PayloadAction<Entity>) {
        state.byId[action.payload.id] = action.payload;
      },
      upsertMany(state, action: PayloadAction<Entity[]>) {
        for (const r of action.payload) state.byId[r.id] = r;
      },
      removeOne(state, action: PayloadAction<string>) {
        delete state.byId[action.payload];
      },
      clearAll(state) {
        state.byId = {};
      },
    },
  });
}

export const unitsSlice = makeCollection("units");
export const buyersSlice = makeCollection("buyers");
export const entriesSlice = makeCollection("carton_entries");
export const rowsSlice = makeCollection("carton_rows");
export const usersSlice = makeCollection("users");
export const userBuyersSlice = makeCollection("user_buyers");
export const notificationsSlice = makeCollection("notifications");

interface SyncState {
  online: boolean;
  hydrated: boolean;
  lastSyncAt: number | null;
  syncing: boolean;
}
export const syncSlice = createSlice({
  name: "sync",
  initialState: {
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
    hydrated: false,
    lastSyncAt: null,
    syncing: false,
  } as SyncState,
  reducers: {
    setOnline(state, action: PayloadAction<boolean>) {
      state.online = action.payload;
    },
    setHydrated(state, action: PayloadAction<boolean>) {
      state.hydrated = action.payload;
    },
    setSyncing(state, action: PayloadAction<boolean>) {
      state.syncing = action.payload;
    },
    setLastSync(state, action: PayloadAction<number>) {
      state.lastSyncAt = action.payload;
    },
  },
});
