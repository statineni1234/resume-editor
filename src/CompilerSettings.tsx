import { useState } from 'react';
import type { CompilerSettings as Settings, EngineChoice } from './compile';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  engine: 'browser' | 'server' | null;
  serverVersion: string | null;
}

const CHOICES: { value: EngineChoice; label: string; help: string }[] = [
  { value: 'auto', label: 'Automatic', help: 'Use a compile server when one answers, otherwise compile in the browser.' },
  { value: 'browser', label: 'In this browser', help: 'TeX Live in WebAssembly. Nothing to install; downloads the engine once.' },
  { value: 'server', label: 'Compile server', help: 'Native pdflatex from Docker, the desktop app or `npm run server`. Fastest.' },
];

export function CompilerSettingsButton({ settings, onChange, engine, serverVersion }: Props) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(settings.serverUrl);

  return (
    <div className="popover-anchor">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Choose how LaTeX is compiled">
        <span className={`dot dot-${engine ?? 'none'}`} /> LaTeX: {engine === 'server' ? 'server' : engine === 'browser' ? 'in browser' : '…'}
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="LaTeX compiler">
          <div className="card-title">Compile LaTeX with</div>
          {CHOICES.map((c) => (
            <label key={c.value} className="radio">
              <input type="radio" name="engine" checked={settings.choice === c.value} onChange={() => onChange({ ...settings, choice: c.value })} />
              <span>
                <b>{c.label}</b>
                <small>{c.help}</small>
              </span>
            </label>
          ))}
          <label className="field">
            <span>Compile server address (blank = this site)</span>
            <div className="row">
              <input value={url} placeholder="http://localhost:8080" onChange={(e) => setUrl(e.target.value)} />
              <button onClick={() => onChange({ ...settings, serverUrl: url.trim().replace(/\/+$/, '') })}>Save</button>
            </div>
          </label>
          <p className="hint">
            {serverVersion ? (
              <>Server found: {serverVersion}</>
            ) : (
              <>No compile server at {settings.serverUrl || 'this site'}. Run <code>docker compose up</code> and enter http://localhost:8080 to use it.</>
            )}
          </p>
          <button onClick={() => setOpen(false)}>Done</button>
        </div>
      )}
    </div>
  );
}
