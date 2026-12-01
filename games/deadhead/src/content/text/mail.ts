// The mail's words (SPEC 7.6, M5+): the posts, the post office's counter, the sacks, the contracts. SPEC 3
// applies: the sector's own post, nobody else's.

export const MAIL_TEXT: Record<string, string> = {
  'job.mail': 'mail',
  // A post is a government's, or a free port's own.
  'post.government': 'the post of {polity}',
  'post.free': 'the {place} post office',
  // The counter (SPEC 7.6): pigeonholes by destination, behind a grille.
  'post.head': 'The post office',
  'post.intro': 'Pigeonholes behind the grille, a sack or a pile in each, tagged for where it goes. Paid when it gets there.',
  'post.none': 'Nothing waiting to go. The clerk sorts what came in.',
  'post.noOffice': 'Too small a port for a post office.',
  'post.row': '{place}: {n|n:sack:sacks}, {age}. {each} a sack, {days|n:day:days} out.',
  'post.ageToday': 'posted today',
  'post.age': 'the oldest {n|n:day:days} old',
  'post.takeAll': 'Take them ({n})',
  'post.takeTon': 'Take a ton ({n})',
  'post.name': 'The clerk knows you: {word}.',
  'post.word.none': 'a stranger to {post}',
  'post.word.bad': '{post} has stopped giving you sacks',
  'post.word.poor': '{post} gives you sacks and counts them twice',
  'post.word.fair': '{post} takes you for an ordinary carrier',
  'post.word.good': '{post} saves the good sacks for you',
  'post.room': 'Room in the hold for {n|n:sack:sacks}.',
  'why.noPost': 'No post office here.',
  'why.postRefuses': 'The clerk won\'t give you sacks.',
  'why.noMail': 'Nothing in that pigeonhole.',
  'jobs.mail': '{n|n:sack:sacks} of mail for {place}',
  'log.take.mail': 'You sign for {n|n:sack:sacks} of mail for {place}, {pay} marks when it gets there.',
};
