import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { App } from '../src/App';

test('identifies the workbench in its main landmark', () => {
  const html = renderToStaticMarkup(<App />);
  expect(html).toMatch(/<main\b[^>]*>.*<h1\b[^>]*>LocalPulse<\/h1>.*<\/main>/s);
});
