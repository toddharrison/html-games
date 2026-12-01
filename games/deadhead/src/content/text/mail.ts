// The mail's words (SPEC 7.6, M5+): the posts, the post office's counter, the sacks, the contracts. SPEC 3
// applies: the sector's own post, nobody else's.

export const MAIL_TEXT: Record<string, string> = {
  'job.mail': 'mail',
  // A post is a government's, or a free port's own.
  'post.government': 'the {polity} Post',
  'post.free': 'the {place} post office',
};
