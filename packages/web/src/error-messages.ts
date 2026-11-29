const apiCodes = new Map([
  ['invalid_document', '工作区文档格式无效或无法读取。'],
  ['invalid_path', '工作区路径无效。'],
  ['not_found', '找不到指定的工作区文件。'],
  ['conflict', '工作区中已有同名文件，或当前操作存在冲突。'],
  ['invalid_request', 'HTTP 请求无效或使用了不支持的选项。'],
  ['request_too_large', '请求体超出大小限制。'],
  ['response_too_large', '目标服务的响应超出大小限制。'],
  ['timeout', '目标服务响应超时。'],
  ['upstream_failed', '无法连接目标服务或读取其响应。'],
  ['aborted', '请求已取消。'],
]);

const apiStatuses = new Map([
  [400, '请求无效，请检查字段、环境变量和请求体。'],
  [401, '本地会话已失效，请刷新页面后重试。'],
  [403, '本地服务拒绝访问，请从工作台地址直接打开。'],
  [404, '找不到所请求的资源。'],
  [413, '提交的内容超出大小限制。'],
  [415, '本地服务只接受 JSON 请求。'],
]);

export function localApiError(status: number, code: unknown, cause: unknown) {
  const detail = typeof code === 'string' ? apiCodes.get(code) : undefined;
  const fallback = status >= 500 ? '本地服务出错' : '本地 API 请求失败';
  return new Error(detail ?? apiStatuses.get(status) ?? `${fallback}（HTTP ${status}）。`, { cause });
}

const sharedMessages = new Map([
  ['Invalid JSON request body', '请求体不是有效的 JSON。'],
  ['Expected an absolute HTTP(S) URL without credentials', '请输入不含凭据的完整 HTTP 或 HTTPS URL。'],
  ['Basic auth username cannot contain a colon', 'Basic 认证的用户名不能包含冒号。'],
  ['Invalid request header name or value', '请求头的名称或值无效。'],
  ['Template size limit exceeded', '模板超出大小限制。'],
  ['Expanded template size limit exceeded', '展开后的模板超出大小限制。'],
  ['Template reference limit exceeded', '模板中的变量引用过多。'],
  ['JSONPath exceeds the length limit.', 'JSONPath 超出长度限制。'],
  ['JSONPath exceeds the step limit.', 'JSONPath 的路径层级过多。'],
  ['JSONPath exceeds the match limit.', 'JSONPath 的匹配结果过多。'],
  ['JSON exceeds the depth limit for type generation', 'JSON 嵌套过深，无法生成类型。'],
  ['JSON exceeds the size limit for type generation', 'JSON 数据量过大，无法生成类型。'],
  ['cURL import: expected curl at the start of the command', '请输入以 curl 开头的命令。'],
  ['cURL import: unsupported option', '命令包含不支持的 cURL 选项。'],
  ['cURL import: missing option value', 'cURL 选项缺少值。'],
  ['cURL import: expected exactly one URL', '请在 cURL 命令中指定一个 URL。'],
  ['cURL import: unterminated quote', 'cURL 命令中有未闭合的引号。'],
  ['cURL import: file and stdin inputs are not supported', '不支持从文件或标准输入读取 cURL 数据。'],
]);

export function errorText(error: unknown, fallback = '本地操作失败。'): string {
  if (!(error instanceof Error)) return fallback;
  const message = error.message;
  const known = sharedMessages.get(message);
  if (known) return known;
  if (message.startsWith('Unsupported JSONPath.')) return '不支持此 JSONPath 语法。请使用 $、.name、[0]、["name"] 或 [*]。';
  if (message.startsWith('Missing variable: ')) return '缺少变量：' + message.slice('Missing variable: '.length);
  if (message.startsWith('Variable cycle: ')) return '变量存在循环引用：' + message.slice('Variable cycle: '.length);
  if (message.startsWith('Variable depth limit exceeded: ')) {
    return '变量引用层级过多：' + message.slice('Variable depth limit exceeded: '.length);
  }
  return /^\p{Script=Han}/u.test(message) ? message : fallback;
}
