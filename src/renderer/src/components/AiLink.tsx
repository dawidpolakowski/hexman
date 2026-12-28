// SPDX-License-Identifier: Apache-2.0
import { useEffect, useState } from 'react'
import type { AiAction, SharedResult } from '../../../shared/ai'
import ConfirmDialog from './ConfirmDialog'

interface Props {
  busy: boolean
  dirty: boolean
  summary: SharedResult[]
  onLoad: (source: string) => void
  onStatus: (status: string) => void
}

export default function AiLink({
  busy,
  dirty,
  summary,
  onLoad,
  onStatus
}: Props): React.JSX.Element {
  const [connected, setConnected] = useState(false)
  const [proposal, setProposal] = useState('')
  const [review, setReview] = useState(false)
  const [message, setMessage] = useState('')
  const [waiting, setWaiting] = useState(false)
  useEffect(
    () =>
      window.api.onProposal((source) => {
        setProposal(source)
        setMessage('')
        onStatus('Review')
      }),
    [onStatus]
  )

  async function act(action: AiAction): Promise<void> {
    setWaiting(true)
    setMessage('')
    try {
      await window.api.aiSession(action)
      if (action.type === 'start' || action.type === 'stop') {
        setConnected(action.type === 'start')
        onStatus(action.type === 'start' ? 'AI on' : '')
        setProposal('')
      } else if (action.type === 'copy-token' || action.type === 'copy-url') {
        setMessage(action.type === 'copy-token' ? 'Token copied' : 'URL copied')
      } else if (action.type === 'share') {
        setMessage('Summary shared')
      } else {
        if (action.type === 'accepted') onLoad(proposal)
        setReview(false)
        setProposal('')
        onStatus('AI on')
      }
    } catch {
      setMessage('Could not update the AI link. Disconnect and try again.')
    } finally {
      setWaiting(false)
    }
  }

  return (
    <div className="ai-link">
      <div className="sheet-actions">
        <strong>AI link</strong>
        {connected ? (
          <>
            <span className="chip chip-ok">Local MCP</span>
            <button className="mini-btn" onClick={() => act({ type: 'copy-url' })}>
              Copy URL
            </button>
            <button className="mini-btn" onClick={() => act({ type: 'copy-token' })}>
              Copy token
            </button>
            <button
              className="mini-btn"
              disabled={waiting || busy || !!proposal || !summary.length}
              onClick={() => act({ type: 'share', results: summary })}
            >
              Share summary
            </button>
            <button className="mini-btn" disabled={waiting} onClick={() => act({ type: 'stop' })}>
              Disconnect
            </button>
          </>
        ) : (
          <button className="mini-btn" disabled={waiting} onClick={() => act({ type: 'start' })}>
            Start local MCP
          </button>
        )}
        {proposal && (
          <>
            <button
              className="btn btn-primary"
              disabled={busy || waiting}
              onClick={() => setReview(true)}
            >
              Review proposal
            </button>
            <button
              className="mini-btn"
              disabled={waiting}
              onClick={() => act({ type: 'declined' })}
            >
              Decline
            </button>
          </>
        )}
        <span className="hint" role="status">
          {message}
        </span>
      </div>
      <p className="hint">
        {connected
          ? 'Use the URL and bearer token in a trusted local MCP client. Share summary sends only line numbers, status codes, pass flags and timings.'
          : 'Let a local MCP client propose a sheet. You review it, run it and choose whether to share a summary.'}
      </p>
      {review && (
        <ConfirmDialog
          title="Review AI proposal"
          confirmLabel="Use sheet"
          onConfirm={() => act({ type: 'accepted' })}
          onCancel={() => setReview(false)}
        >
          <p className="hint">
            Check destinations, methods and variable references. Running this sheet can send data
            from your active environment. {dirty && 'Using it will replace your unsaved edits.'}
          </p>
          <pre className="proposal-code">{proposal}</pre>
        </ConfirmDialog>
      )}
    </div>
  )
}
