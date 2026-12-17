import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry, ToolExecutionPipeline, executeToolBatch } from '@deepseek-ai/dsh-tools/pipeline'
import { apply } from '../lib/index.js'
import { committedPatchChanges } from '../lib/host-adapter.js'

// 真实执行管线；仅用固定的工具返回值模拟文件服务，不依赖用户 profile。
export async function testHost(check) {
  const tmp = fs.realpathSync(os.tmpdir())
  const cwd = fs.mkdtempSync(path.join(tmp, 'wg-rc3-'))
  const at = (file) => path.join(cwd, file)
  // queueSave 是异步的，等 Node 排空 I/O 后再清理本次创建的目录。
  process.once('exit', () => {
    if (path.dirname(cwd) === tmp && path.basename(cwd).startsWith('wg-rc3-') && fs.realpathSync(cwd) === cwd) {
      fs.rmSync(cwd, { recursive: true, force: true })
    }
  })

  const before = 'We enrolled 42 participants (d = 0.51, p = 0.03; Fig. 2).'
  const after = 'We enrolled 87 participants (d = 0.79, p = 0.001; Fig. 5).'
  const residue = 'As requested by the reviewer, we have revised the manuscript.'
  const change = (file, oldText = before, newText = after) => ({ path: at(file), before: oldText, after: newText })
  const op = (kind, ...changes) => ({ kind, status: 'completed', changes })
  const commit = (...operations) => ({ phase: 'commit', cancelled: false, operations })
  const edit = op('update', change('manuscript.md'))
  const moved = op('move', change('manuscript-moved.tex', null), change('old.tex', before, null))
  const partial = { ...op('move', change('paper-copy.txt', null, residue)), status: 'failed' }
  const { writes, removed } = committedPatchChanges(commit(moved, partial))
  check('patch: 移动并修改使用源文件原文，源文件删除不另审', writes[0]?.before === before && writes[0]?.path === at('manuscript-moved.tex'))
  check('patch: 移动未删源时仍审实际写入的目标', writes.length === 2 && writes[1]?.after === residue && removed.length === 1 && removed[0] === at('old.tex'))
  const noChanges = value => { const p = committedPatchChanges(value); return !p.writes.length && !p.removed.length }
  check('patch: 预检、取消不审', noChanges({ ...commit(edit, moved), phase: 'preflight' }) &&
    noChanges({ ...commit(edit, moved), cancelled: true }))
  const ignored = committedPatchChanges(commit(
    op('delete', change('old.md', before, null)), ...['skipped', 'unknown', 'failed'].map(status => ({ ...edit, status })),
    null, op('add', null, { path: 'relative.md', before: null, after }, { path: at('paper.md'), after }),
  ))
  check('patch: 忽略失败、跳过、未知和不完整记录，删除只清理旧状态', !ignored.writes.length && ignored.removed.length === 1 && ignored.removed[0] === at('old.md'))

  const ctx = new Context()
  const tools = new NativeToolRegistry()
  tools.checkGuards = () => undefined
  const flushed = []
  const agent = { id: 'test', session: { header: { cwd: at('not-the-current-cwd') } }, inject: message => flushed.push(message) }
  let skill
  ctx.provide('tools', tools)
  ctx.provide('workingDirectory', { get: session => session === agent.session ? cwd : undefined })
  ctx.provide('skills', { registerProvider: factory => { skill = factory() } })
  apply(ctx, { stateFile: at('state.json'), maxAutoInjectPerTurn: 2 })
  check('rc.3: 13 个工具均能注册', tools.getAll().length === 13)
  check('rc.3: 包内 skill 正常注册', (await skill?.list())?.[0]?.name === 'writing-guard')
  const pipeline = new ToolExecutionPipeline(ctx, tools)
  let seq = 0
  async function run(name, args = {}) {
    const calls = [{ type: 'tool_call', id: `wg-${++seq}`, name, arguments: JSON.stringify(args) }]
    const batch = await executeToolBatch({ calls, agent, signal: new AbortController().signal }, pipeline)
    return batch.results[0].result
  }
  const texts = result => (result.additionalContexts ?? []).map(m => m.content[0].text)
  fs.mkdirSync(at('samples'))
  fs.writeFileSync(at('samples/manuscript.md'), before)
  const audit = await run('writing_audit', { filePath: 'samples/manuscript.md' })
  check('rc.3: 手动审计取会话目录而非进程目录', !audit.isError && audit.value.includes('写作纪律检查报告'))
  for (const name of ['writing_style_profile', 'writing_journal_profile']) {
    const stats = await run(name, { learnDir: 'samples' })
    check(`rc.3: ${name} 按会话目录学习`, !stats.isError && stats.value.includes('1 个成功读取'))
  }

  let value, host, block = false
  const output = { schema: { type: 'object', additionalProperties: true }, render: () => [{ type: 'text', text: 'ok' }] }
  const patchTool = defineTool({
    name: 'apply_patch', description: 'patch fixture', parameters: {}, host: 'bound', output,
    execute: async () => { if (!value) throw new Error('preflight failed'); return value },
  })
  tools.register({ ...patchTool, resolveHost: () => host })
  ctx.on('tools/post-execute', (_exec, _result, next) => block
    ? { kind: 'block', feedback: [{ type: 'text', text: 'blocked' }] } : next())
  const failed = await run('apply_patch')
  check('rc.3: 拒绝的补丁不发通知', failed.isError && !texts(failed).length)
  value = commit(edit, moved, op('add', change('manuscript-new.md', null, residue)),
    op('add', change('paper.js', null, residue)), op('add', change('manuscript.docx', null, residue)), partial)
  block = true
  const blocked = await run('apply_patch')
  check('rc.3: block 不审计、不推进指纹', blocked.isError && !texts(blocked).length)
  block = false
  host = { id: 'other-machine' }
  const remote = await run('apply_patch')
  check('rc.3: 远端路径不按本地文件审计', !remote.isError && !texts(remote).length)
  host = undefined
  const patched = await run('apply_patch')
  check('rc.3: 多文件补丁两条即时通知进入最终结果', !patched.isError && texts(patched).length === 2, JSON.stringify(patched.error))
  check('rc.3: 普通更新和移动均能检测数值漂移', texts(patched).length === 2 && texts(patched).every(t => t.includes('scholarship-lock')))
  check('rc.3: 重复提交不重复提醒', texts(await run('apply_patch')).length === 0)
  value = commit(op('update', change('manuscript-new.md', residue, before)))
  check('rc.3: 修正单文件可清零', texts(await run('apply_patch'))[0]?.includes('清零'))
  ctx.emit('agent/turn-stopping', { agent, turn: 1 })
  check('rc.3: 只补发另一文件的待办，不审脚本或二进制', flushed.length === 1 && flushed[0].content[0].text.includes('paper-copy.txt'))
  value = commit(op('add', change('manuscript-new.md', null, after)))
  check('rc.3: 新增文件不能拿旧路径的基线比较', !texts(await run('apply_patch')).length)

  tools.register(defineTool({
    name: 'edit', description: 'edit fixture', parameters: { file_path: { type: 'string' } },
    output, execute: async () => { fs.writeFileSync(at('samples/manuscript.md'), after); return { path: at('samples/manuscript.md') } },
  }))
  fs.symlinkSync(at('samples'), at('alias'), process.platform === 'win32' ? 'junction' : 'dir')
  const single = await run('edit', { file_path: 'alias/manuscript.md' })
  check('rc.3: 单文件 edit 仍捕获写前快照', texts(single)[0]?.includes('scholarship-lock'), JSON.stringify(single.error))
  const real = fs.realpathSync.native(at('samples/manuscript.md'))
  value = commit(op('update', { path: real, before, after }))
  const repeated = await run('apply_patch')
  check('rc.3: 别名 edit 和真实路径补丁共享指纹，不重复通知', !repeated.isError && !texts(repeated).length)
  value = commit(op('delete', { path: real, before: after, after: null }))
  const deleted = await run('apply_patch')
  value = commit(op('update', { path: real, before, after }))
  check('rc.3: 删除不审计，复用路径不继承旧指纹', !deleted.isError && !texts(deleted).length && texts(await run('apply_patch'))[0]?.includes('scholarship-lock'))
  ctx.emit('agent/turn-stopping', { agent, turn: 2 })
  value = commit(op('update', { path: path.join(fs.realpathSync.native(cwd), '03_evidence', 'results.md'), before, after }))
  check('rc.3: 补丁按工作区真实路径识别知识库目录', texts(await run('apply_patch'))[0]?.includes('scholarship-lock'))
}
