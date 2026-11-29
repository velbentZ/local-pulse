import { exportRequestSnippet, interpolateTemplate, materializeRequest, requestSchema } from '@localpulse/shared';
import type { EnvironmentDocument, RequestDocument, SnippetFormat } from '@localpulse/shared';
import type { RequestLocation } from './api';

export function newDraft(): RequestDocument {
  return { version: 1, name: 'Untitled request', method: 'GET', url: '',
    query: [], headers: [], auth: { kind: 'none' }, body: { kind: 'none' } };
}

export function validateDraft(draft: RequestDocument) {
  const result = requestSchema.safeParse(draft);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new Error(issue.path.join('.') + ': ' + issue.message);
  }
  return result.data;
}

function validId(id: string) {
  return /^[a-z0-9][a-z0-9_-]{0,79}$/.test(id) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(id);
}

export function validateLocation(location: RequestLocation) {
  const { collection, path } = location;
  if (!validId(collection)) throw new Error('Use a lowercase collection ID with letters, digits, dashes or underscores.');
  const segments = path.split('/');
  if (path.length > 512 || segments.length > 12 || path === 'collection' || !segments.every(validId)) {
    throw new Error('Use a path of lowercase IDs separated by slashes, without a file extension.');
  }
}

export function buildSnippet(draft: RequestDocument, environment: EnvironmentDocument | undefined, format: SnippetFormat) {
  const secretMarkers: string[] = [];
  const variables = Object.fromEntries(Object.entries(environment?.variables ?? {}).map(([name, value]) => {
    if (typeof value === 'string') return [name, value];
    const marker = 'LOCALPULSE_SECRET_' + name.toUpperCase();
    secretMarkers.push(marker);
    return [name, marker];
  }));
  const wire = materializeRequest(validateDraft(draft), variables);
  // Present a replaceable placeholder rather than Base64-encoding one.
  if (draft.auth.kind === 'basic' && [draft.auth.username, draft.auth.password].some(
    text => secretMarkers.some(marker => interpolateTemplate(text, variables).includes(marker)),
  )) {
    wire.headers = wire.headers.map(([name, value]) =>
      [name, name === 'Authorization' ? 'Basic LOCALPULSE_SECRET_BASIC_AUTH' : value]);
  }
  return exportRequestSnippet(wire, format);
}
