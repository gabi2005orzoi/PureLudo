import { describe, expect, it } from 'vitest'

describe('setup', () => {
  it('rulează suita de teste cu TypeScript strict', () => {
    const label: string = 'PureLudo'
    expect(label).toBe('PureLudo')
  })
})
