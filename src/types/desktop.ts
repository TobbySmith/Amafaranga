export type DesktopUpdateState =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'portable'
  | 'dev'
  | 'error';

export interface DesktopUpdateStatus {
  state: DesktopUpdateState;
  currentVersion?: string;
  version?: string;
  percent?: number;
  message?: string;
}

export interface AmafarangaDesktopBridge {
  platform: 'windows';
  isDesktopApp: true;
  getVersion?: () => Promise<string>;
  checkForUpdates?: () => Promise<{ ok: boolean } & DesktopUpdateStatus>;
  installUpdate?: () => void;
  onUpdateStatus?: (callback: (status: DesktopUpdateStatus) => void) => () => void;
}

export function getDesktopBridge(): AmafarangaDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as Window & { amafarangaDesktop?: AmafarangaDesktopBridge })
    .amafarangaDesktop;
  return candidate?.isDesktopApp ? candidate : null;
}
