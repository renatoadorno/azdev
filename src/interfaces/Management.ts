import type { StatsFilters } from './Stats';

/** `sprint brief`: the sprint at a glance. */
export interface SprintBriefParams extends StatsFilters {
  /** Sprint name, number, path, GUID or `current` (default). */
  sprint?: string;
  /** An item in progress this many days or more in its state counts as stuck. */
  stuckDays: number;
  /** Rows listed per risk; the count covers them all. */
  top: number;
}

/** `workitem digest`: one row per story. */
export interface StoryDigestParams {
  /** These stories, in this order; or the stories of `sprint`. */
  ids?: number[];
  sprint?: string;
  /** With `sprint`: the parents of my items in it. */
  mine?: boolean;
  /** With `sprint`: which types are stories (default: the flows' `parentTypes`). */
  types?: string[];
  /** Flow to audit every story with (default: the one for its type). */
  flow?: string;
  teamId?: string;
}

/** `workitem changes`: what was done to a set of cards in a window. */
export interface ChangesParams {
  since: Date;
  /** Cards in this sprint (the default scope: `current`). */
  sprint?: string;
  /** This story and its direct children. */
  story?: number;
  /** Only what this person did (e-mail, display name or `@me`). */
  by?: string;
  /** Only cards assigned to this user now. */
  assignedTo?: string;
  /** One row per card instead of one per story. */
  cards?: boolean;
  teamId?: string;
}
