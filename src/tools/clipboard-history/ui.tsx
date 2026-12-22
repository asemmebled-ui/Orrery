import { useEffect, useMemo, useState } from 'react'
import type { ClipView } from '../../shared/ipc'
import { parseWebUrl } from '../../shared/manifest'
import { plural } from '../../shared/format'
import { GLYPH, Icon } from '../../renderer/components/Icon'
import { ToolFrame } from '../../renderer/components/ToolFrame'
import { call, did, patchSettings, useUi } from '../../renderer/lib/store'
import tool from './manifest'

const PIN = 'M9 4h6l-1 6 3 3H7l3-3z M12 13v7'
export default function Clips() {
  const [v, setV] = useState<ClipView | null>(null)
  const [find, setFind] = useState('')
  useEffect(() => { void call('clips:view').then((x) => setV(x ?? null)); return window.orrery.on('clips', setV) }, [])
  const on = useUi((s) => s.app.settings.clipboardHistory)
  const list = useMemo(() => { const f = find.trim().toLowerCase(); const l = (v?.list ?? []).filter((c) => !f || c.text.toLowerCase().includes(f)); return [...l.filter((c) => c.pinned), ...l.filter((c) => !c.pinned)] }, [v, find])
  const copy = async (id: string): Promise<void> => { if (await did('clips:copy', id)) useUi.getState().notify('Copied. Paste it anywhere.') }
  if (!v) return null
  return (
    <ToolFrame
      tool={tool} savesFiles={false} action={on ? { label: v.paused ? 'Carry on remembering' : 'Pause', run: () => void call('clips:pause', !v.paused) } : { label: 'Turn it on', run: () => patchSettings({ clipboardHistory: true }) }}
      settings={
        <>
          <p role="status"><b>{!on ? 'Off.' : v.paused ? 'Paused.' : 'On.'}</b> {!on ? 'Nothing you copy is being remembered.' : v.paused ? 'What you copy now is not remembered.' : 'Text you copy is remembered here.'}</p>
          <ul className="promises">
            <li>Only text, and only on this PC. The file is locked to your Windows account.</li>
            <li>What a password manager marks as private is skipped{v.skipped ? `. ${plural(v.skipped, 'time')} so far` : ''}.</li>
            <li>A password copied from somewhere that does not mark it would be kept. Pause first, or remove it here.</li>
            <li>The newest 300 are kept. Pinned ones stay.</li>
          </ul>
          <div className="chips">{on && <button className="btn small" onClick={() => patchSettings({ clipboardHistory: false })}>Turn it off</button>}<button className="btn small" disabled={!v.list.length} onClick={() => void call('clips:clear')}>Delete the history…</button></div>
        </>
      }
    >
      {!v.list.length ? <div className="well"><span className="figure"><Icon path={tool.icon} size={58} /></span><h2 className="display">{on ? 'Copy something' : 'Off until you turn it on'}</h2><p>{on ? 'It appears here, ready to use again. What was on the clipboard before you turned this on is left out.' : 'Then every text you copy is kept here to find and use again.'}</p></div> : (
        <div className="clips-view">
          <input className="input" type="search" autoFocus aria-label="Find in what you copied" placeholder="Find in what you copied" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) void copy(list[0].id) }} />
          <ul className="clip-list" aria-label="Copied text">
            {list.map((c) => { const link = parseWebUrl(c.text); return (
              <li key={c.id} data-pinned={c.pinned}>
                <button className="clip-text" title="Copy this again" onClick={() => void copy(c.id)}><span>{c.text.trim().slice(0, 600)}</span><small>{new Date(c.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}{c.text.length > 200 ? `, ${c.text.length.toLocaleString()} characters` : ''}{link ? ', a link' : ''}</small></button>
                <button className="icon-btn" aria-pressed={c.pinned} aria-label={c.pinned ? 'Unpin' : 'Pin'} title={c.pinned ? 'Unpin' : 'Pin'} onClick={() => void call('clips:pin', { id: c.id, on: !c.pinned })}><Icon path={PIN} size={16} /></button>
                <button className="icon-btn" aria-label="Remove" title="Remove" onClick={() => void call('clips:remove', c.id)}><Icon path={GLYPH.close} size={14} /></button>
              </li>
            ) })}
            {!list.length && <li className="dim">Nothing you copied has that in it.</li>}
          </ul>
        </div>
      )}
    </ToolFrame>
  )
}
