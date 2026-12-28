// SPDX-License-Identifier: Apache-2.0
export interface SharedResult {
  line: number
  status: number | null
  passed: boolean
  ms: number | null
}

export type AiAction =
  | { type: 'start' | 'stop' | 'copy-url' | 'copy-token' | 'accepted' | 'declined' }
  | { type: 'share'; results: SharedResult[] }
