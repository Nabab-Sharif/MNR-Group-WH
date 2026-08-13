import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

const CHANNEL_NAME = "mnr_online_users";
let channel: RealtimeChannel | null = null;
let currentUserId: string | null = null;
const listeners = new Set<(ids: Set<string>) => void>();
let latest: Set<string> = new Set();

function computeOnline(): Set<string> {
  if (!channel) return new Set();
  const state = channel.presenceState<{ user_id: string }>();
  const ids = new Set<string>();
  Object.values(state).forEach((entries: any[]) => {
    entries.forEach((e) => e?.user_id && ids.add(e.user_id));
  });
  return ids;
}

function emit() {
  latest = computeOnline();
  listeners.forEach((cb) => cb(latest));
}

export function joinPresence(userId: string) {
  if (currentUserId === userId && channel) return;
  leavePresence();
  currentUserId = userId;
  channel = supabase.channel(CHANNEL_NAME, {
    config: { presence: { key: userId } },
  });
  channel
    .on("presence", { event: "sync" }, emit)
    .on("presence", { event: "join" }, emit)
    .on("presence", { event: "leave" }, emit)
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel!.track({
          user_id: userId,
          online_at: new Date().toISOString(),
        });
        emit();
      }
    });
}

export function leavePresence() {
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
  currentUserId = null;
  latest = new Set();
  listeners.forEach((cb) => cb(latest));
}

export function subscribeOnline(cb: (ids: Set<string>) => void): () => void {
  listeners.add(cb);
  cb(latest);
  return () => {
    listeners.delete(cb);
  };
}
