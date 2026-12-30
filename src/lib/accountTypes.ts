export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

/** One own submission from `GET /api/account/submissions` or an update reply. */
export type AccountSubmission = {
  id: string;
  kind: 'theme' | 'extension';
  themeName: string;
  status: SubmissionStatus;
  uploadedAt: string;
  tags: import('../data/themes').ThemeTag[];
  description?: string;
  fileName?: string;
  fileSize?: number;
  feedback?: string;
  feedbackAt?: string;
  downloadUrl: string;
  /** Only set for approved submissions. */
  galleryUrl?: string;
};
