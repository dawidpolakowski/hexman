// SPDX-License-Identifier: Apache-2.0
import rune from '../assets/rune.png'
import type { Environment } from '../model'

interface Props {
  environments: Environment[]
  activeEnvId: string | null
  onActivateEnv: (id: string | null) => void
  focus: boolean
  onFocusChange: (focus: boolean) => void
  light: boolean
  onThemeChange: (light: boolean) => void
}

export default function TopBar(p: Props): React.JSX.Element {
  return (
    <header className="topbar">
      <div className="brand">
        <img src={rune} className="brand-mark" width="40" height="40" alt="" />
        <div className="brand-text">
          <span className="brand-name">Hexman</span>
          <span className="brand-tagline">From testers to testers</span>
        </div>
      </div>

      <label className="env-picker">
        <span>Environment</span>
        <select
          value={p.activeEnvId ?? ''}
          aria-label="Active environment"
          onChange={(e) => p.onActivateEnv(e.target.value || null)}
        >
          <option value="">No environment</option>
          {p.environments.map((env) => (
            <option key={env.id} value={env.id}>
              {env.name}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="btn focus-toggle"
        aria-pressed={p.focus}
        title="Toggle focus mode (Ctrl or Command + Shift + F)"
        onClick={() => p.onFocusChange(!p.focus)}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
        {p.focus ? 'Exit focus' : 'Focus'}
      </button>
      <button
        type="button"
        className="btn theme-toggle"
        aria-label={p.light ? 'Switch to dark theme' : 'Switch to light theme'}
        title={p.light ? 'Switch to dark theme' : 'Switch to light theme'}
        onClick={() => p.onThemeChange(!p.light)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          fill="none"
          aria-hidden="true"
        >
          {p.light ? (
            <path d="M17.5 12A8 8 0 0 1 8 2.5 8 8 0 1 0 17.5 12Z" />
          ) : (
            <>
              <circle cx="10" cy="10" r="4" />
              <path d="M10 1v2m0 14v2M1 10h2m14 0h2M3.6 3.6 5 5m10 10 1.4 1.4M3.6 16.4 5 15M15 5l1.4-1.4" />
            </>
          )}
        </svg>
      </button>
    </header>
  )
}
