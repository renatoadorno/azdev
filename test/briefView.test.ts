import { describe, expect, it } from 'bun:test';
import { BRIEF_COMMENT_CHARS, briefView, clipText, outlineText } from '../src/services/briefView';

describe('outlineText', () => {
  it('gives the headings and the length of a text that has them', () => {
    const text = '## Context\nwhy\n\n## Scope\nwhat\n### Out of scope\nnot this';
    expect(outlineText(text)).toEqual({ chars: text.length, sections: 'Context | Scope | Out of scope' });
  });

  it('gives the start of a text with no headings', () => {
    const text = 'x'.repeat(500);
    const outline = outlineText(text);
    expect(outline.chars).toBe(500);
    expect(outline.start).toBe(`${'x'.repeat(200)}…`);
  });
});

describe('clipText', () => {
  it('leaves a short text alone and clips a long one with an ellipsis', () => {
    expect(clipText('short', 10)).toBe('short');
    expect(clipText('a long text here', 6)).toBe('a long…');
  });
});

describe('briefView', () => {
  const view = {
    id: 12,
    State: 'Active',
    Title: 'Story',
    url: 'https://dev.azure.com/org/p/_workitems/edit/12',
    parent: { id: 1, Title: 'Epic' },
    description: '## Goal\nship it',
    acceptanceCriteria: 'works',
    children: [{ id: 13 }],
    links: [{ link: 'Related', id: 14 }],
    artifacts: [{ name: 'Pull Request', url: 'vstfs:///Git/PullRequestId/1' }],
    hyperlinks: ['https://example.com'],
    attachments: [],
    images: ['https://a/1.png', 'https://a/2.png'],
    comments: { total: 9, shown: 1, items: [{ id: 5, author: 'Ana', text: 'y'.repeat(BRIEF_COMMENT_CHARS + 50) }] },
  };

  it('keeps fields, parent, children and links as they are', () => {
    const brief = briefView(view);
    expect(brief.State).toBe('Active');
    expect(brief.parent).toEqual(view.parent);
    expect(brief.children).toEqual(view.children);
    expect(brief.links).toEqual(view.links);
  });

  it('outlines the texts, counts the url lists and drops the browser url', () => {
    const brief = briefView(view);
    expect(brief.description).toEqual({ chars: 15, sections: 'Goal' });
    expect(brief.acceptanceCriteria).toEqual({ chars: 5, start: 'works' });
    expect(brief).toMatchObject({ artifacts: 1, hyperlinks: 1, images: 2 });
    expect('attachments' in brief).toBe(false);
    expect('url' in brief).toBe(false);
  });

  it('clips comment texts and keeps the total', () => {
    const comments = briefView(view).comments as { total: number; items: Array<{ text: string; author: string }> };
    expect(comments.total).toBe(9);
    expect(comments.items[0]!.author).toBe('Ana');
    expect(comments.items[0]!.text).toHaveLength(BRIEF_COMMENT_CHARS + 1);
  });

  it('does not change the view it was given', () => {
    briefView(view);
    expect(view.url).toBeDefined();
    expect(view.comments.items[0]!.text).toHaveLength(BRIEF_COMMENT_CHARS + 50);
  });
});
