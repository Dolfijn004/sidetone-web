import { SUBMIT_TAGS, type ThemeTag } from '../data/themes.js';
import type { AccountSubmission } from './accountTypes.js';
import type { StoredThemeMeta } from './themeStore.js';

/** One own submission for the account page. Never includes owner, theme internals or file path. */
export function toAccountSubmission(meta: StoredThemeMeta): AccountSubmission {
  const tags = meta.tags.filter((tag): tag is ThemeTag => (SUBMIT_TAGS as readonly string[]).includes(tag));
  return {
    id: meta.id,
    kind: meta.kind ?? 'theme',
    themeName: meta.themeName,
    status: meta.status,
    uploadedAt: meta.uploadedAt,
    tags,
    ...(typeof meta.description === 'string' && meta.description ? { description: meta.description } : {}),
    ...(typeof meta.fileName === 'string' ? { fileName: meta.fileName } : {}),
    ...(typeof meta.fileSize === 'number' ? { fileSize: meta.fileSize } : {}),
    ...(typeof meta.feedback === 'string' && meta.feedback ? { feedback: meta.feedback } : {}),
    ...(typeof meta.feedbackAt === 'string' && meta.feedbackAt ? { feedbackAt: meta.feedbackAt } : {}),
    downloadUrl: `/api/themes/${meta.id}/file`,
    ...(meta.status === 'approved' ? { galleryUrl: '/' } : {}),
  };
}
