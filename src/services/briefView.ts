import { headings } from './descriptionTemplates';

/** Longest comment text a brief view keeps. */
export const BRIEF_COMMENT_CHARS = 400;
/** Start of a description with no headings, kept in its place. */
const BRIEF_START_CHARS = 200;
/** A long spec has dozens of headings; the first ones say what it covers. */
const BRIEF_SECTIONS_CHARS = 300;

const URL_LISTS = ['artifacts', 'hyperlinks', 'attachments', 'images'] as const;
const TEXT_FIELDS = ['description', 'acceptanceCriteria'] as const;

export function clipText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max).trimEnd()}…`;
}

/** How long a text is and how it is organised: its headings, or its start when it has none. */
export function outlineText(text: string): { chars: number; sections?: string; start?: string } {
  const sections = headings(text);
  return sections.length
    ? { chars: text.length, sections: clipText(sections.join(' | '), BRIEF_SECTIONS_CHARS) }
    : { chars: text.length, start: clipText(text, BRIEF_START_CHARS) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clipComments(comments: unknown): unknown {
  if (!isRecord(comments) || !Array.isArray(comments.items)) return comments;
  const items = comments.items.map(item =>
    isRecord(item) && typeof item.text === 'string' ? { ...item, text: clipText(item.text, BRIEF_COMMENT_CHARS) } : item,
  );
  return { ...comments, items };
}

/**
 * A `workitem view` small enough to read many cards at once: the same fields, parent,
 * children and links; the description and acceptance criteria as an outline; comment
 * texts clipped; url lists as counts; no browser url (it is built from the id).
 */
export function briefView(view: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const entries = Object.entries(view).flatMap(([key, value]): Array<[string, unknown]> => {
    if (key === 'url') return [];
    if ((TEXT_FIELDS as readonly string[]).includes(key)) return typeof value === 'string' ? [[key, outlineText(value)]] : [];
    if ((URL_LISTS as readonly string[]).includes(key)) return Array.isArray(value) && value.length ? [[key, value.length]] : [];
    if (key === 'comments') return [[key, clipComments(value)]];
    return [[key, value]];
  });
  return Object.fromEntries(entries);
}
