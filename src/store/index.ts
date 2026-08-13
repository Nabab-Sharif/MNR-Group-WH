import { configureStore, Middleware } from "@reduxjs/toolkit";
import {
  unitsSlice,
  buyersSlice,
  entriesSlice,
  rowsSlice,
  usersSlice,
  userBuyersSlice,
  notificationsSlice,
  syncSlice,
} from "./slices";
import { idbBulkPut, idbDelete, StoreName } from "./idb";

const sliceToStore: Record<string, Exclude<StoreName, "meta" | "outbox">> = {
  units: "units",
  buyers: "buyers",
  carton_entries: "carton_entries",
  carton_rows: "carton_rows",
  users: "users",
  user_buyers: "user_buyers",
  notifications: "notifications",
};

const persistMiddleware: Middleware = () => (next) => (action: any) => {
  const result = next(action);
  try {
    const [sliceName, actionName] = String(action.type).split("/");
    const storeName = sliceToStore[sliceName];
    if (!storeName) return result;
    if (actionName === "upsertOne") {
      idbBulkPut(storeName, [action.payload]).catch(() => {});
    } else if (actionName === "upsertMany" || actionName === "hydrate") {
      idbBulkPut(storeName, action.payload).catch(() => {});
    } else if (actionName === "removeOne") {
      idbDelete(storeName, action.payload).catch(() => {});
    }
  } catch {
    /* ignore */
  }
  return result;
};

export const store = configureStore({
  reducer: {
    units: unitsSlice.reducer,
    buyers: buyersSlice.reducer,
    carton_entries: entriesSlice.reducer,
    carton_rows: rowsSlice.reducer,
    users: usersSlice.reducer,
    user_buyers: userBuyersSlice.reducer,
    notifications: notificationsSlice.reducer,
    sync: syncSlice.reducer,
  },
  middleware: (getDefault) =>
    getDefault({ serializableCheck: false }).concat(persistMiddleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
