import { useId, useMemo, useState } from 'react';
import { generateResponseTypes } from '@localpulse/shared';
import type { JsonValue, ResponseTypeFormat } from '@localpulse/shared';
import { Modal } from './modal';
import { errorText } from './resource';

export function ResponseTypesDialog({ value, onDismiss }: { value: JsonValue; onDismiss: () => void }) {
  const id = useId();
  const [format, setFormat] = useState<ResponseTypeFormat>('typescript');
  const [feedback, setFeedback] = useState('');
  const output = useMemo(() => {
    try { return { code: generateResponseTypes(value, format) }; }
    catch (error) { return { error: errorText(error) }; }
  }, [value, format]);
  return <Modal title="Generate response types" onDismiss={onDismiss}>
    <div className="field">
      <label htmlFor={id}>Language</label>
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
        <label htmlFor={id + '-output'}>Generated types</label>
        <textarea id={id + '-output'} value={output.code} rows={12} readOnly onFocus={event => event.currentTarget.select()} />
      </div>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(output.code); setFeedback('Copied.'); }
        catch { setFeedback('Select and copy the types manually.'); }
      }}>Copy types</button>
      <span role="status"> {feedback}</span>
    </>}
    <div className="actions"><button type="button" onClick={onDismiss}>Close</button></div>
  </Modal>;
}
