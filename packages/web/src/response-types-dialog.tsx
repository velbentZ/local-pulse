import { useId, useMemo, useState } from 'react';
import { generateResponseTypes } from '@localpulse/shared';
import type { JsonValue, ResponseTypeFormat } from '@localpulse/shared';
import { Modal } from './modal';
import { errorText } from './error-messages';

export function ResponseTypesDialog({ value, onDismiss }: { value: JsonValue; onDismiss: () => void }) {
  const id = useId();
  const [format, setFormat] = useState<ResponseTypeFormat>('typescript');
  const [feedback, setFeedback] = useState('');
  const output = useMemo(() => {
    try { return { code: generateResponseTypes(value, format) }; }
    catch (error) { return { error: errorText(error, '无法生成响应类型。') }; }
  }, [value, format]);
  return <Modal title="生成响应类型" onDismiss={onDismiss}>
    <div className="field">
      <label htmlFor={id}>编程语言</label>
      <select id={id} value={format} autoFocus onChange={event => {
        setFormat(event.target.value as ResponseTypeFormat);
        setFeedback('');
      }}>
        <option value="typescript">TypeScript</option><option value="go">Go</option>
        <option value="pydantic">Python (Pydantic v2)</option>
      </select>
    </div>
    {output.code === undefined ? <p className="problem" role="alert">{output.error}</p> : <>
      <div className="field">
        <label htmlFor={id + '-output'}>生成的类型</label>
        <textarea id={id + '-output'} value={output.code} rows={12} readOnly onFocus={event => event.currentTarget.select()} />
      </div>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(output.code); setFeedback('已复制。'); }
        catch { setFeedback('请选中生成的类型代码并手动复制。'); }
      }}>复制类型代码</button>
      <span role="status"> {feedback}</span>
    </>}
    <div className="actions"><button type="button" onClick={onDismiss}>关闭</button></div>
  </Modal>;
}
