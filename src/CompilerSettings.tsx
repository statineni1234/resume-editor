import { Settings2 } from 'lucide-react';
import { useDisclosure } from './ActionMenu';
import { useState } from 'react';
import { IS_MOBILE_APP, type CompilerSettings as Settings, type EngineChoice } from './compile';

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  engine: 'browser' | 'server' | null;
  serverVersion: string | null;
}

const CHOICES: { value: EngineChoice; label: string; help: string }[] = [
  { value: 'auto', label: 'Automatic', help: IS_MOBILE_APP ? 'Compile on this device, or on the compile server below if you enter one.' : 'Use a compile server when one answers, otherwise compile in the browser.' },
  IS_MOBILE_APP
    ? { value: 'browser', label: 'On this device', help: 'TeX Live in WebAssembly, built into the app. Works offline.' }
    : { value: 'browser', label: 'In this browser', help: 'TeX Live in WebAssembly. Nothing to install; downloads the engine once.' },
  { value: 'server', label: 'Compile server', help: 'Native pdflatex from Docker, the desktop app or `npm run server`. Fastest.' },
];

export function CompilerSettingsButton({ settings, onChange, engine, serverVersion }: Props) {
  const { open, setOpen, anchor } = useDisclosure();
  const [url, setUrl] = useState(settings.serverUrl);

  return (
    <div className="popover-anchor" ref={anchor}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} title="LaTeX compiler settings" aria-label={`LaTeX settings, ${engine ?? 'connecting'}`}>
        <Settings2 />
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
