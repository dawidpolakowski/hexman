// SPDX-License-Identifier: Apache-2.0
import ConfirmDialog from './ConfirmDialog'
import type { ImportLine } from '../workspace'

interface Props {
  fileName: string
  lines: ImportLine[]
  onConfirm: () => void
  onCancel: () => void
}

function ImportDialog({ fileName, lines, onConfirm, onCancel }: Props): React.JSX.Element {
  const shown = lines.filter((l) => l.total > 0)
  const replacing = shown.reduce((n, l) => n + l.replacing, 0)

  return (
    <ConfirmDialog
      title="Import workspace"
      confirmLabel="Import"
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p className="modal-file" title={fileName}>
        {fileName}
      </p>
      <table className="import-summary">
        <tbody>
          {shown.map((l) => (
            <tr key={l.label}>
              <th>{l.label}</th>
              <td>{l.total}</td>
              <td className="import-replacing">
                {l.replacing > 0 && `${l.replacing} replace existing`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        {replacing > 0
          ? 'Items that already exist here are replaced by the imported version. Everything else is added.'
          : 'Everything is added next to what you already have.'}
      </p>
    </ConfirmDialog>
  )
}

export default ImportDialog
