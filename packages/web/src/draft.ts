import { exportRequestSnippet, interpolateTemplate, materializeRequest, requestSchema } from '@localpulse/shared';
import type { EnvironmentDocument, RequestDocument, SnippetFormat } from '@localpulse/shared';
import type { RequestLocation } from './api';

export function newDraft(): RequestDocument {
  return { version: 1, name: '未命名请求', method: 'GET', url: '',
    query: [], headers: [], auth: { kind: 'none' }, body: { kind: 'none' } };
}

export function validateDraft(draft: RequestDocument) {
  const result = requestSchema.safeParse(draft);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new Error(`请检查请求字段：${issue.path.join('.') || '请求内容'}。`, { cause: result.error });
  }
  return result.data;
}

function validId(id: string) {
  return /^[a-z0-9][a-z0-9_-]{0,79}$/.test(id) && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(id);
}

export function validateLocation(location: RequestLocation) {
  const { collection, path } = location;
  if (!validId(collection)) throw new Error('集合 ID 只能使用小写英文字母、数字、连字符或下划线。');
  const segments = path.split('/');
  if (path.length > 512 || segments.length > 12 || path === 'collection' || !segments.every(validId)) {
    throw new Error('请使用由斜杠分隔的小写 ID 作为请求路径，无需填写扩展名。');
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
