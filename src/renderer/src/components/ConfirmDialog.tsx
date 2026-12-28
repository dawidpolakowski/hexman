// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef } from 'react'

interface Props {
  destructive?: boolean
  title: string
  children: React.ReactNode
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

function ConfirmDialog({
  destructive,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel
}: Props): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby="confirm-title"
      onCancel={onCancel}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect()
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom)
          onCancel()
      }}
    >
      <h2 id="confirm-title" className="modal-title">
        {title}
      </h2>
      {children}
      <div className="modal-actions">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button className={destructive ? 'btn btn-stop' : 'btn btn-primary'} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}

export default ConfirmDialog
