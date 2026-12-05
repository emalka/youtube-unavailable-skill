/*
 * Turn one play-test reading into a category.
 *
 * reading: { ok, status, reason, errText, hasTitle }
 *   ok        the video started playing (or a pre-roll ad was showing)
 *   status    ytInitialPlayerResponse.playabilityStatus.status
 *   reason    ytInitialPlayerResponse.playabilityStatus.reason
 *   errText   text of the error panel on the watch page
 *   hasTitle  YouTube still shows a title for the video
 *
 * returns { category, viewerDependent, conclusive }
 *   viewerDependent  the video may play for a different viewer (signed in,
 *                    or in another country)
 *   conclusive       false when the reading says nothing about the video
 *                    itself and the entry must be tested again
 */
const VIEWER_DEPENDENT = new Set(['blocked_country', 'age_restricted', 'members_only']);
const INCONCLUSIVE = new Set(['bot_check', 'playback_error', 'no_start']);

function categoryOf({ ok, status, reason, errText, hasTitle }) {
  if (ok) return 'playable';
  // " | " keeps words of the two texts from joining into a phrase of their own.
  const text = `${errText || ''} | ${reason || ''}`.toLowerCase().replace(/[’`]/g, "'");
  const empty = !errText && !reason;
  const has = (...words) => words.some(w => text.includes(w));

  // Not about the video: the browser or YouTube is not playing anything now.
  if (has('not a bot')) return 'bot_check';
  if (has('try again later', 'something went wrong', 'an error occurred')) return 'playback_error';

  if (has('private video', 'video is private')) return 'private';
  if (has('confirm your age', 'age-restricted')) return 'age_restricted';
  if (has('members-only', 'join this channel')) return 'members_only';
  if (has('in your country')) return 'blocked_country';
  // Before the copyright rule: an account terminated for copyright is gone.
  if (has('terminated', 'removed by the uploader', 'violating', 'no longer available', "n't available anymore", 'not available anymore')) return 'deleted';
  if ((has('blocked') && has('claimed content')) || has('copyright')) return 'blocked_claim';
  if (has('unavailable', 'not available')) return hasTitle ? 'unavailable_no_reason' : 'deleted';
  if (empty && (!status || status === 'OK')) return 'no_start';
  return 'other';
}

export function classify(reading) {
  const category = categoryOf(reading);
  return { category, viewerDependent: VIEWER_DEPENDENT.has(category), conclusive: !INCONCLUSIVE.has(category) };
}
