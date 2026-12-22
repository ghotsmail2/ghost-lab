// Run after npm run build. Exercise the shipped handlers, not just JSX.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
const dir = new URL('../dist/' + html.match(/src="\/(assets\/[^/]+\/)index-/)[1], import.meta.url)
const asset = name => readFile(new URL(name, dir), 'utf8')
const { loadChillQueue, splitQueue, activeSince } = await import(new URL('chill-queue.js', dir))

test('Click event cannot confirm checkout. Only the dialog can confirm.', async () => {
  const pos = await asset('POSPage-CxiIf3bD.js')
  const guard = pos.match(/async function Se\(confirmedUnclocked = false\) \{[^]*?setShowAttendanceConfirm\(false\);/)[0]
  const click = pos.match(/onClick: ([^,]+),\s*disabled: f \|\| \(!pendingCheckout/)[1]
  const confirm = pos.match(/onClick:(\(\)=>Se\(!0\)),children:"ยืนยันบิล/)[1]
  async function showsDialog(handler, overrides = {}) {
    let shown
    await vm.runInNewContext(guard + '} (' + handler + ')({type:"click"})', {
      pendingCheckout: null, n: {key: 'chill'}, isOnShift: false,
      setShowAttendanceConfirm(value) { shown = value }, ...overrides,
    })
    return shown
  }
  assert.equal(await showsDialog(click), true)
  assert.equal(await showsDialog('Se'), true)
  assert.equal(await showsDialog(confirm), false)
  assert.equal(await showsDialog(click, {isOnShift:true}), false)
  assert.equal(await showsDialog(click, {pendingCheckout:{}}), false)
  assert.equal(await showsDialog(click, {n:{key:'garage'}}), false)
})

test('Midnight keeps open orders, even beyond 12. Old orders remain accessible.', async () => {
  const now = Date.parse('2026-12-23T00:02:00+07:00')
  const rows = Array.from({length:18}, (_, id) => ({
    id, created_at: id ? '2026-12-22T23:58:00+07:00' : '2026-10-01T01:00:00+07:00'
  }))
  const client = {
    from(name) { assert.equal(name, 'bills'); return this },
    select(fields) { assert.match(fields, /branches!inner/); return this },
    eq(k,v) { assert.deepEqual([k,v], ['branches.key','chill']); return this },
    in(k,v) { assert.deepEqual(v,k==='kitchen_status'?['received','preparing','ready']:['pending_approval','approved','paid']); return this },
    order() { return this },
    range(start) { return {data:rows.slice(start,start+10),count:rows.length} }
  }
  const result = splitQueue(await loadChillQueue(client),now)
  assert.deepEqual(result.active, rows.slice(1))
  assert.deepEqual(result.older, rows.slice(0,1))
  assert.equal(activeSince(now),'2026-12-21T17:02:00.000Z')
  assert.match(await asset('ChillPOS-BQLUwLf9.js'),/splitQueue\(next\).active/)
  assert.match(await asset('ChillKitchen-ctZhfUP1.js'), /loadChillQueue\(m\)/)
  assert.match(await asset('order-notifications.js'), /gte\.\$\{activeSince\(\)\}/)
})
