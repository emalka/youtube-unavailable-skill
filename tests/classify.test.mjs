import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../skills/youtube-unavailable-finder/scripts/lib/classify.mjs';

const r = (o) => ({ ok: false, status: 'UNPLAYABLE', reason: 'Video unavailable', errText: '', hasTitle: true, ...o });
const cat = (o) => classify(r(o)).category;

test('playable', () => assert.equal(classify(r({ ok: true, status: 'OK', reason: '' })).category, 'playable'));
test('claim', () => assert.equal(cat({ errText: 'Video unavailable It was blocked due to the claimed content by SME.' }), 'blocked_claim'));
test('country', () => assert.equal(cat({ errText: 'Video unavailable The uploader has not made this video available in your country' }), 'blocked_country'));
test('age', () => assert.equal(cat({ status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm your age', errText: 'Sign in to confirm your age This video may be inappropriate for some users. Sign in' }), 'age_restricted'));
test('bot check', () => assert.equal(cat({ status: 'LOGIN_REQUIRED', errText: 'Sign in to confirm you’re not a bot This helps protect our community Sign in Learn more' }), 'bot_check'));
test('deleted, empty row', () => assert.equal(cat({ status: 'ERROR', hasTitle: false }), 'deleted'));
test('deleted, terminated account', () => assert.equal(cat({ status: 'ERROR', errText: 'Video unavailable This video is no longer available because the YouTube account associated with this video has been terminated.' }), 'deleted'));
test('no reason, title shown', () => assert.equal(cat({ errText: 'Video unavailable This video is not available' }), 'unavailable_no_reason'));
test('private', () => assert.equal(cat({ status: 'LOGIN_REQUIRED', reason: 'Private video', errText: 'Private video Sign in if you’ve been granted access to this video', hasTitle: false }), 'private'));
test('nothing started', () => assert.equal(cat({ status: 'OK', reason: '' }), 'no_start'));
test('other', () => assert.equal(cat({ status: 'UNPLAYABLE', reason: '', errText: 'Something new' }), 'other'));
test('flags', () => {
  assert.deepEqual(classify(r({ errText: 'available in your country' })), { category: 'blocked_country', viewerDependent: true, conclusive: true });
  assert.equal(classify(r({ errText: 'not a bot' })).conclusive, false);
  assert.equal(classify(r({ status: 'OK', reason: '' })).conclusive, false);
  assert.equal(classify(r({ errText: 'blocked due to the claimed content' })).viewerDependent, false);
});

// Findings from the branch review.
test('"try again later" is not a verdict on the video', () => {
  const c = classify(r({ status: 'OK', reason: '', errText: 'An error occurred. Please try again later. (Playback ID: abc) Learn More' }));
  assert.deepEqual(c, { category: 'playback_error', viewerDependent: false, conclusive: false });
});
test('"something went wrong" is not a verdict either', () =>
  assert.equal(cat({ status: 'OK', reason: '', errText: 'Something went wrong. Refresh or try again later.' }), 'playback_error'));
test('terminated for copyright is deleted, not a claim block', () =>
  assert.equal(cat({ status: 'ERROR', hasTitle: false, errText: 'Video unavailable This video is no longer available because the YouTube account associated with this video has been terminated due to multiple third-party notifications of copyright infringement.' }), 'deleted'));
test('"This video is private"', () => assert.equal(cat({ status: 'LOGIN_REQUIRED', hasTitle: false, errText: 'Video unavailable This video is private' }), 'private'));
test('"isn’t available anymore"', () => assert.equal(cat({ status: 'ERROR', reason: '', hasTitle: false, errText: 'This video isn’t available anymore' }), 'deleted'));
test('members-only depends on the viewer', () =>
  assert.deepEqual(classify(r({ reason: '', errText: 'Join this channel to get access to members-only content like this video, and other exclusive perks.' })), { category: 'members_only', viewerDependent: true, conclusive: true }));
