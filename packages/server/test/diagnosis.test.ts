import { expect, test } from 'vitest';
import { diagnosisContext, diagnosisFromEnvironment } from '../src/diagnosis.js';

test('diagnosis accepts only HTTP failure status and allowlisted methods', () => {
  expect(diagnosisContext('GET', 404)).toEqual({ method: 'GET', status: 404 });
  expect(diagnosisContext('PRIVATEVALUE', 503)).toEqual({ method: 'OTHER', status: 503 });
  for (const status of [200, 302, 399, 600, 499.5, NaN]) {
    expect(diagnosisContext('GET', status)).toBeUndefined();
  }
});

test('configuration requires a model and a safe explicit URL', () => {
  const model = { LOCALPULSE_AI_MODEL: 'local-model' };
  expect(diagnosisFromEnvironment(model)).toBeUndefined();
  for (const url of ['file:///model', 'https://user:secret@example.test/v1', 'http://example.test/v1',
    'https://example.test/v1?secret=1', 'https://example.test/v1#fragment']) {
    expect(diagnosisFromEnvironment({ ...model, LOCALPULSE_AI_BASE_URL: url })).toBeUndefined();
  }
  expect(diagnosisFromEnvironment({ ...model, LOCALPULSE_AI_BASE_URL: 'http://127.0.0.1:9999/v1/',
    LOCALPULSE_AI_API_KEY: 'provider-key' })).toEqual({
    endpoint: 'http://127.0.0.1:9999/v1/chat/completions', model: 'local-model', apiKey: 'provider-key',
  });
});
