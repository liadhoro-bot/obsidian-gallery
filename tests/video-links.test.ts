import assert from 'node:assert/strict'
import test from 'node:test'
import { findVideoUrl, instagramPaneRatio, parseVideoLink } from '../lib/video-links'

test('each platform link becomes its official embed player', () => {
  const embeds: [string, string, boolean][] = [
    ['youtu.be/abc123', 'https://www.youtube.com/embed/abc123', false],
    ['https://m.youtube.com/watch?v=abc123&t=4', 'https://www.youtube.com/embed/abc123', false],
    ['https://youtube.com/shorts/abc123?si=x', 'https://www.youtube.com/embed/abc123', true],
    ['https://www.youtube.com/live/abc123', 'https://www.youtube.com/embed/abc123', false],
    ['https://www.instagram.com/reel/Cx_1-a/?igsh=abc', 'https://www.instagram.com/p/Cx_1-a/embed/', true],
    ['https://www.instagram.com/some.painter/reel/Cx1/', 'https://www.instagram.com/p/Cx1/embed/', true],
    ['https://www.instagram.com/p/Cx1/', 'https://www.instagram.com/p/Cx1/embed/', true],
    ['https://www.tiktok.com/@painter/video/123456?is_from_webapp=1', 'https://www.tiktok.com/player/v1/123456?rel=0', true],
    ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871', false],
    ['https://vimeo.com/76979871/ab12cd', 'https://player.vimeo.com/video/76979871?h=ab12cd', false],
    ['https://www.facebook.com/reel/123', 'https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F123&show_text=false', true],
    ['https://www.facebook.com/watch/?v=123', 'https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Fwatch%2F%3Fv%3D123&show_text=false', false],
  ]
  for (const [url, embedUrl, isTall] of embeds) {
    const link = parseVideoLink(url)
    assert.equal(link?.embedUrl, embedUrl, url)
    assert.equal(link?.isTall, isTall, url)
  }
})

test('share links are videos that still need resolving', () => {
  for (const url of [
    'https://vm.tiktok.com/ZMabc/',
    'https://www.tiktok.com/t/ZTabc/',
    'https://www.instagram.com/share/reel/BAabc/',
    'https://www.facebook.com/share/r/1Ab/',
    'https://fb.watch/abc/',
  ]) {
    const link = parseVideoLink(url)
    assert.ok(link, url)
    assert.equal(link.embedUrl, null, url)
  }
})

test('other pages and lookalike hosts are not videos', () => {
  for (const url of [
    null, '', 'not a link', 'javascript:alert(1)', 'data:text/html,x',
    'https://notyoutube.com/watch?v=abc', 'https://youtube.com.evil.test/watch?v=abc',
    'https://www.instagram.com/painter/', 'https://www.tiktok.com/@painter',
    'https://www.facebook.com/photo/?fbid=1', 'https://vimeo.com/about',
    'https://scontent.cdninstagram.com/photo.jpg',
  ]) assert.equal(parseVideoLink(url), null, String(url))
})

test('a card that only mentions a video gives up its link', () => {
  assert.equal(
    findVideoUrl('By painter. Watch: https://www.instagram.com/reel/Cx1/\n\nNice blends'),
    'https://www.instagram.com/reel/Cx1/'
  )
  assert.equal(findVideoUrl('See https://example.com/a'), null)
})

test("Instagram's player is cropped to the video, or to its 4:5 cover when it won't play", () => {
  const page = (height: number, width: number) => `{\\"dimensions\\":{\\"height\\":${height},\\"width\\":${width}}`
  assert.equal(instagramPaneRatio(page(640, 640)), 1)
  assert.equal(instagramPaneRatio(page(360, 640)), 0.5625)
  assert.equal(instagramPaneRatio(page(960, 540)), 960 / 540)
  assert.equal(instagramPaneRatio(page(960, 540) + '<span class="WatchOnInstagram">'), 1.25)
  assert.equal(instagramPaneRatio('<html>Log in</html>'), null)
})
