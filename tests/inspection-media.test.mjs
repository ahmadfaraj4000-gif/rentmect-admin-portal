import test from 'node:test';
import assert from 'node:assert/strict';
import {extensions, isVideo, prepareMedia, validateMedia} from '../src/inspectionMedia.js';

const MB = 1024 ** 2;
const file = (type, size) => ({name: 'inspection.' + extensions[type], type, size});

test('inspection uploads accept supported photo and video formats with separate limits', () => {
  for (const [type, extension] of Object.entries(extensions)) {
    const video = type.startsWith('video/');
    const limit = (video ? 250 : 20) * MB;
    assert.equal(isVideo('staff-id.' + extension.toUpperCase()), video);
    assert.doesNotThrow(() => validateMedia(file(type, limit)));
    assert.throws(() => validateMedia(file(type, limit + 1)), /exceeds/);
  }
  assert.throws(() => validateMedia(file('video/mp4', 0)), /empty/);
  assert.throws(() => validateMedia(file('text/html', 12)), /unsupported/);
});

test('preserve photos and short videos exactly', async () => {
  for (const original of [file('image/jpeg', 15 * MB), file('video/mp4', 8 * MB)])
    assert.equal(await prepareMedia(original), original);
});

test('unencodable clips only fall back to the original within the storage limit', async () => {
  const original = file('video/quicktime', 50 * MB);
  assert.equal(await prepareMedia(original), original);
  await assert.rejects(prepareMedia(file('video/quicktime', 50 * MB + 1)), /shorter clip/);
});
