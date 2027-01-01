export type Kind = 'hackathon';
export type Topic = 'ai' | 'web3' | 'other';

export interface Item {
  /** Stable across checks: `<source>:<the site's own id>`. */
  id: string;
  source: string;
  kind: Kind;
  title: string;
  url: string;
  org?: string;
  topics: Topic[];
  prize?: string;
  /** ISO times. */
  startsAt?: string;
  deadline?: string;
  /** When the site says the event was launched. Old ones are never announced as new. */
  launchedAt?: string;
  online?: boolean;
  place?: string;
}

export interface Source {
  name: string;
  label: string;
  home: string;
  /** A site that can honestly have nothing open. Elsewhere, nothing found means the page changed. */
  mayBeEmpty?: boolean;
  fetch(): Promise<Item[]>;
}

export interface Settings {
  ai: boolean;
  web3: boolean;
  other: boolean;
  irl: boolean;
}

export const DEFAULT_SETTINGS: Settings = { ai: true, web3: true, other: false, irl: true };
