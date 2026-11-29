import { expect, test } from 'vitest';
import { selectWebFile } from '../src/web-distribution.js';

test('maps only the workbench and flat build assets to files and MIME types', () => {
  expect(selectWebFile('/?source=demo')).toEqual({ file: 'index.html', type: 'text/html; charset=utf-8' });
  expect(selectWebFile('/assets/index-build.css?v=1')).toEqual({
    file: 'assets/index-build.css', type: 'text/css; charset=utf-8',
  });
  for (const url of ['/api/health', '/assets/../index.html', '/assets/%2e%2e/entry.js',
    '/assets/sub/entry.js', '/assets/entry.js.map', '//assets/entry.js']) {
    expect(selectWebFile(url), url).toBeUndefined();
  }
});
