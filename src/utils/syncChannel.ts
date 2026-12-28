export type SyncTopic = 'finance' | 'preferences';
export type SyncSource = 'local' | 'remote';

type SyncListener = (topic: SyncTopic, source: SyncSource) => void;

const CHANNEL_NAME = 'amafaranga_live_sync_v1';
const STORAGE_PING_KEY = 'amafaranga_sync_ping_v1';

let channel: BroadcastChannel | null = null;
const localListeners = new Set<SyncListener>();

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
  }
  return channel;
}

export function notifyLocalSync(
  topic: SyncTopic,
  source: SyncSource = 'local'
): void {
  const payload = JSON.stringify({ topic, source, ts: Date.now() });
  for (const listener of localListeners) {
    try {
      listener(topic, source);
    } catch {
      // Ignore listener errors
    }
  }
  try {
    getChannel()?.postMessage({ topic, source, ts: Date.now() });
  } catch {
    // Ignore BroadcastChannel errors
  }
  try {
    localStorage.setItem(STORAGE_PING_KEY, payload);
  } catch {
    // Ignore restricted storage
  }
}

export function subscribeLocalSync(onSync: SyncListener): () => void {
  localListeners.add(onSync);
  const bc = getChannel();

  const handleMessage = (
    event: MessageEvent<{ topic?: SyncTopic; source?: SyncSource }>
  ) => {
    if (event.data?.topic) {
      onSync(event.data.topic, event.data.source ?? 'remote');
    }
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_PING_KEY && event.newValue) {
      try {
        const parsed = JSON.parse(event.newValue) as {
          topic?: SyncTopic;
          source?: SyncSource;
        };
        if (parsed.topic) onSync(parsed.topic, parsed.source ?? 'remote');
      } catch {
        // Ignore malformed storage payload
      }
    }
  };

  bc?.addEventListener('message', handleMessage);
  window.addEventListener('storage', handleStorage);

  return () => {
    localListeners.delete(onSync);
    bc?.removeEventListener('message', handleMessage);
    window.removeEventListener('storage', handleStorage);
  };
}
