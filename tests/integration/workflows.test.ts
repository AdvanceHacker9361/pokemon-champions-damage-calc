// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

interface Step {
  uses?: string
  run?: string
  with?: Record<string, string>
}

function readSteps(file: string, job: string): Step[] {
  const workflow = parse(readFileSync(`.github/workflows/${file}.yml`, 'utf8'))
  return workflow.jobs[job].steps
}

describe('GitHub Actions', () => {
  it.each([['ci', 'check'], ['deploy', 'deploy']])('%s では npm 実行前に Node 24 を設定する', (file, job) => {
    const steps = readSteps(file, job)
    const install = steps.findIndex(step => step.run === 'npm ci')
    expect(install).toBeGreaterThan(0)
    const setup = steps.slice(0, install)
    expect(setup).toContainEqual(expect.objectContaining({ uses: 'actions/checkout@v7' }))
    expect(setup).toContainEqual(expect.objectContaining({
      uses: 'actions/setup-node@v7',
      with: expect.objectContaining({ 'node-version': '24', cache: 'npm' }),
    }))
  })

  it('ビルド後に Node 24 対応の Pages アクションで dist を公開する', () => {
    const steps = readSteps('deploy', 'deploy')
    const build = steps.findIndex(step => step.run === 'npm run build')
    expect(build).toBeGreaterThan(0)
    expect(steps).toContainEqual(expect.objectContaining({ uses: 'actions/configure-pages@v6' }))
    const upload = steps.findIndex(step => step.uses === 'actions/upload-pages-artifact@v5')
    expect(upload).toBeGreaterThan(build)
    expect(steps[upload].with?.path).toBe('dist')
    expect(steps.findIndex(step => step.uses === 'actions/deploy-pages@v5')).toBeGreaterThan(upload)
  })
})
