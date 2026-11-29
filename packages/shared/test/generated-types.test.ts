import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import * as shared from '../src/index.js';

const require = createRequire(import.meta.url);
const available = (tool: string, args: string[]) => spawnSync(tool, args).status === 0;
const python = process.env.LOCALPULSE_TEST_PYTHON ?? 'python3';
const sample = {
  rows: [{ id: 1, label: null, score: 0 }, { id: 2, label: 'ok' }, { id: 3 }],
  mixed: [1, 'two', null, []],
  'user-id': { abc: true },
  user_id: { xyz: false },
  'case\u000akey': 'line',
  broken: { '': 1, 'a,b': 2, '"': 3 },
  dash: { '-': 4 },
  backtick: { '`': 6 },
  true: { enabled: true },
  aliases: { class: 1, 'class!': 2, model_dump: 3, _private: 4, str: 5 },
} satisfies shared.JsonValue;

function generate(value: shared.JsonValue, format: shared.ResponseTypeFormat, name?: string) {
  expect(shared.generateResponseTypes).toBeTypeOf('function');
  return shared.generateResponseTypes(value, format, name);
}

function inTemp(run: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'localpulse-types-'));
  try { run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

function command(dir: string, bin: string, args: string[]) {
  const result = spawnSync(bin, args, { cwd: dir, encoding: 'utf8', timeout: 60_000 });
  expect(result.status, String(result.error ?? '') + result.stderr + result.stdout).toBe(0);
}

test('TypeScript accepts the sample and rejects missing required fields and invalid nulls', () => inTemp((dir) => {
  writeFileSync(join(dir, 'sample.ts'), generate(sample, 'typescript', '123 payload') + `
const example: Response123Payload = ${JSON.stringify(sample)};
// @ts-expect-error id must be present in each entry
example.rows = [{ label: null }];
// @ts-expect-error score may be omitted, but not null
example.rows = [{ id: 1, score: null }];
example.rows = [{ id: 1 }, { id: 2, label: null }];
`);
  writeFileSync(join(dir, 'root.ts'), generate([[], [1, null]], 'typescript') + '\nconst root: Response = [[], [3, null]];\n');
  command(dir, process.execPath, [require.resolve('typescript/bin/tsc'), '--noEmit', '--strict', '--exactOptionalPropertyTypes', 'sample.ts', 'root.ts']);
}));

test('emits Go and Pydantic root types without using raw inputs as identifiers', () => {
  expect(generate([], 'go', '123 payload')).toContain('type Response123Payload []any');
  expect(generate(null, 'go')).toContain('type Response = json.RawMessage');
  expect(generate(null, 'pydantic', '123 payload')).toContain('class Response123Payload(_pydantic.RootModel[None]):');
});

test.skipIf(!available('go', ['version']))('Go round-trips keys, zero, null and omissions', () => inTemp((dir) => {
  writeFileSync(join(dir, 'response.go'), generate(sample, 'go'));
  writeFileSync(join(dir, 'payload.json'), JSON.stringify(sample));
  writeFileSync(join(dir, 'response_test.go'), `package response
import ("encoding/json"; "os"; "reflect"; "testing")
func TestRoundTrip(t *testing.T) {
  input, err := os.ReadFile("payload.json")
  if err != nil { t.Fatal(err) }
  var typed Response
  if err := json.Unmarshal(input, &typed); err != nil { t.Fatal(err) }
  output, err := json.Marshal(typed)
  if err != nil { t.Fatal(err) }
  var a, b any
  if err := json.Unmarshal(input, &a); err != nil { t.Fatal(err) }
  if err := json.Unmarshal(output, &b); err != nil { t.Fatal(err) }
  if !reflect.DeepEqual(a, b) { t.Fatalf("round-trip changed JSON: %s", output) }
}
`);
  command(dir, 'go', ['test', 'response.go', 'response_test.go']);
}), 65_000);

test.skipIf(!available(python, ['--version']))('Python parses aliases, controls and collision cases', () => inTemp((dir) => {
  writeFileSync(join(dir, 'response.py'), generate(sample, 'pydantic', 'User id'));
  writeFileSync(join(dir, 'named.py'), generate([], 'pydantic', 'None'));
  command(dir, python, ['-m', 'py_compile', 'response.py', 'named.py']);
}));

test.skipIf(!available(python, ['-c', 'import pydantic; assert pydantic.__version__.startswith("2.")']))(
  'Pydantic validates aliases and preserves unset and null fields', () => inTemp((dir) => {
    writeFileSync(join(dir, 'response.py'), generate(sample, 'pydantic', 'User id'));
    writeFileSync(join(dir, 'root.py'), generate([[], [1, null]], 'pydantic'));
    writeFileSync(join(dir, 'payload.json'), JSON.stringify(sample));
    command(dir, python, ['-c', `
from pathlib import Path
from json import loads
from pydantic import ValidationError
from response import UserId
from root import Response
payload = loads(Path("payload.json").read_text())
assert UserId.model_validate(payload).model_dump(by_alias=True, exclude_unset=True) == payload
assert Response.model_validate([[], [1, None]]).root == [[], [1, None]]
for row in ({"label": None}, {"id": 1, "score": None}):
    try:
        UserId.model_validate({**payload, "rows": [row]})
    except ValidationError:
        pass
    else:
        raise AssertionError(row)
`]);
  }),
);
