import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createClient } from '@supabase/supabase-js'
import { loadDailyExpenses } from '../src/lib/daily-expenses.js'
import { loadAllTimeBranchCommission, loadCommissionEntries, loadCommissionPayoutHistory, summarizePendingCommission } from '../src/lib/commission-payouts.js'

const pos = await readFile(new URL('../src/pages/POSPage.jsx', import.meta.url), 'utf8')
const expenses = await readFile(new URL('../src/pages/Expenses.jsx', import.meta.url), 'utf8')
const expensesCss = await readFile(new URL('../src/pages/Expenses.css', import.meta.url), 'utf8')
const dailySummary = await readFile(new URL('../src/pages/DailySummary.jsx', import.meta.url), 'utf8')
const restaurantClosing = await readFile(new URL('../src/components/SabinagisaWeeklyClosing.jsx', import.meta.url), 'utf8')
const dailySummaryCss = await readFile(new URL('../src/pages/DailySummary.css', import.meta.url), 'utf8')
const stock = await readFile(new URL('../src/pages/Stock.jsx', import.meta.url), 'utf8')
const stockCss = await readFile(new URL('../src/pages/Stock.css', import.meta.url), 'utf8')
const commission = await readFile(new URL('../src/pages/CommissionPayouts.jsx', import.meta.url), 'utf8')
const commissionQueries = await readFile(new URL('../src/lib/commission-payouts.js', import.meta.url), 'utf8')
const commissionCss = await readFile(new URL('../src/pages/CommissionPayouts.css', import.meta.url), 'utf8')
const login = await readFile(new URL('../src/pages/Login.jsx', import.meta.url), 'utf8')
const loginCss = await readFile(new URL('../src/pages/Login.css', import.meta.url), 'utf8')
const builder = await readFile(new URL('./build-recovered.mjs', import.meta.url), 'utf8')

test('restaurant POS shows personal commission only while the current staff member is clocked in', () => {
  assert.match(pos, /\.eq\('staff_id', staff\.id\).*\.is\('clock_out', null\)/s)
  assert.match(pos, /isOnShift \? Number\(restaurantPreview\?\.myAmount \|\| 0\) : 0/)
  assert.match(pos, /commission: isRestaurant \? \(restaurantPreview\?\.finalPool \?\? restaurantCommission\.amount\) : myCommissionPreview/)
  assert.match(pos, /ค่าคอมของฉัน/)
})

test('dashboard LIVE INSIGHT omits the requested verbose summary line', () => {
  assert.match(builder, /liveDashboardWidgets = liveDashboardWidgets\.replace\(/)
  assert.match(builder, /แสดงยอดจาก .*พนักงานกำลังทำงาน .*ทุกยอดอัปเดตตามตัวกรองสาขาและวันที่/)
})

test('Home dashboard hero uses the requested GHOST GROUP brand copy', () => {
  for (const phrase of ['GHOST GROUP · TWO SOULS, ONE GARAGE', '技 · 味 · 心', 'งานช่าง · รสชาติ · การบริการ', 'GHOST LAB × SABINAGISA']) {
    assert.ok(builder.includes(phrase), `missing home hero text: ${phrase}`)
  }
})

test('Login profile selection uses the editorial brand copy, cinematic glass panel and reduced-motion-safe details', () => {
  for (const phrase of ['GHOST·LAB × SABINAGISA', 'TWO SOULS, ONE GARAGE', '技 · 味 · 心', 'わざ · あじ · こころ', 'งานช่าง · บริการ · อาหาร · ประสบการณ์', '二つの世界、ひとつの美学。', 'สองธุรกิจ หนึ่งมาตรฐาน']) {
    assert.ok(login.includes(phrase) || builder.includes(phrase), `missing login brand text: ${phrase}`)
  }
  assert.match(login, /staff-picker--groups/)
  assert.match(loginCss, /backdrop-filter: blur\(24px\)/)
  assert.match(loginCss, /login-scene-drift/)
  assert.match(loginCss, /prefers-reduced-motion: reduce/)
  assert.match(builder, /login-courtyard-v1\.png/)
  assert.match(builder, /loginHeroSeamlessCss/)
  assert.match(builder, /\.login-brand\{background:transparent!important\}/)
  assert.match(builder, /addEventListener\("wheel",event=>\{const list=event\.target\.closest\?\.\("\.login-card--profiles \.staff-picker"\)/)
  assert.match(builder, /\{capture:true,passive:false\}/)
  assert.match(builder, /Cormorant\+Garamond/)
})

test('Login brand cards switch teams in place and clear the previous profile selection', () => {
  assert.match(login, /function lockBrand\(brand\) \{\s*if \(isSubmitting\) return\s*[\s\S]*setSelected\(null\)\s*setStep\('profile'\)\s*setPin\(''\)\s*setError\(''\)\s*setSearch\(''\)\s*\}/)
  assert.match(login, /aria-pressed=\{activeBrand === 'sabinagisa'\}/)
  assert.match(login, /aria-pressed=\{activeBrand === 'garage'\}/)
  assert.doesNotMatch(login, /className="login-change-team"/)
  assert.match(builder, /setActiveBrand\(R\),i\(null\),u\(""\),c\(""\),a\("profile"\),n\(""\)/)
  assert.doesNotMatch(builder, /className:"login-change-team"/)
})

test('recovered Stock, Expenses, Daily Summary and Commission pages use React classic JSX factory', () => {
  assert.equal((builder.match(/jsxFactory: 'React\.createElement'/g) || []).length, 4)
  assert.doesNotMatch(builder, /jsxFactory: 'e\.jsx'/)
})

test('Daily Closing counts restaurant expenses by Bangkok payment day and preserves Garage creation day', async () => {
  const branches = [{ id: 'chill-id', key: 'chill' }, { id: 'garage-id', key: 'garage' }]
  const start = '2026-12-21T17:00:00.000Z'
  const end = '2026-12-22T16:59:59.999Z'
  const next = '2026-12-22T17:00:00.000Z'
  const requests = []
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async request => {
      const filters = new URL(request.url || request).searchParams
      requests.push(filters)
      if (filters.get('branch_id') === 'eq.chill-id') {
        assert.equal(filters.get('status'), 'eq.paid')
        assert.equal(filters.has('created_at'), false)
        assert.equal(filters.get('or'), `(and(paid_at.gte.${start},paid_at.lt.${next}),and(paid_at.is.null,created_at.gte.${start},created_at.lt.${next}))`)
        return Response.json([
          { id: 'cross-day', amount: 100000, status: 'paid', branch_id: 'chill-id', created_at: '2026-12-20T10:00:00Z', paid_at: '2026-12-22T06:00:00Z' },
          { id: 'legacy', amount: 2000, status: 'paid', branch_id: 'chill-id', created_at: start, paid_at: null },
        ])
      }
      assert.deepEqual(filters.getAll('created_at'), [`gte.${start}`, `lte.${end}`])
      assert.equal(filters.has('status'), false)
      if (!filters.has('branch_id')) assert.equal(filters.get('or'), '(branch_id.neq.chill-id,branch_id.is.null)')
      return Response.json([{ id: 'garage', amount: 3000, branch_id: 'garage-id', created_at: start }])
    } },
  })
  const owner = await loadDailyExpenses(client, branches, null, start, end)
  assert.deepEqual(owner.data.map(row => row.id), ['garage', 'cross-day', 'legacy'])
  assert.equal(owner.data[1].restaurant_paid_date, '2026-12-22T06:00:00Z')
  assert.equal(owner.data[2].restaurant_paid_date, start)
  assert.equal(owner.data[0].restaurant_paid_date, undefined)
  requests.length = 0
  await loadDailyExpenses(client, [branches[0]], 'chill-id', start, end)
  assert.equal(requests.length, 1)
  requests.length = 0
  await loadDailyExpenses(client, [branches[1]], 'garage-id', start, end)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].get('branch_id'), 'eq.garage-id')
  assert.equal(requests[0].has('or'), false)
})

test('Daily Closing Console source is used by production and keeps close-day persistence disabled', () => {
  assert.match(builder, /DailyClosingConsole\.js/)
  assert.match(builder, /import\("\.\/DailyClosingConsole\.js"\)/)
  assert.match(builder, /dailyClosingSource\s*=\s*dailyClosingSource[\s\S]*\.replace\(\/\^import \\\{ supabase \\\} from/)
  assert.match(builder, /WeeklyClosingPanel range=\{\{ start: dateFrom, end: dateTo \|\| dateFrom \}\}/)
  assert.match(dailySummary, /className="daily-closing__hero"/)
  assert.match(dailySummary, /className="daily-closing__close" disabled/)
  assert.match(dailySummary, /ยังไม่บันทึกยอดนับจริงหรือสถานะปิดวัน/)
})

test('restaurant weekly closing uses separate RPCs and requires counted cash', () => {
  assert.match(dailySummary, /restaurantClosingMode, setRestaurantClosingMode\] = useState\(true\)/)
  assert.match(dailySummary, /showRestaurantClosing && <SabinagisaWeeklyClosing/)
  assert.match(builder, /!showRestaurantClosing && .*<WeeklyClosingPanel/)
  assert.match(restaurantClosing, /rpc\('get_sabinagisa_weekly_preview'/)
  assert.match(restaurantClosing, /rpc\('close_sabinagisa_weekly_period'/)
  assert.match(restaurantClosing, /counted !== ''/)
  assert.doesNotMatch(restaurantClosing, /reconcile_unlinked_commission_payouts|rpc\('close_weekly_period'/)
})

test('Commission payout page uses distribution snapshots and existing authorized payout/acknowledgement RPCs', () => {
  assert.match(commissionQueries, /from\('commission_distributions'\)/)
  assert.match(commission, /loadCommissionEntries\(supabase, dateFrom, dateTo,/)
  assert.match(commission, /rpc\('pay_staff_commission'/)
  assert.match(commission, /rpc\('acknowledge_my_commission'/)
  assert.match(commission, /p_bill_ids: group\.unpaidEntries\.map\(row => row\.bill_id\)/)
  assert.match(commission, /Top Pending/)
  assert.match(commission, /commission-console__history-row/)
  assert.match(commission, /commission-console__select/)
  assert.match(commission, /from 'lucide-react'/)
  assert.match(commissionCss, /commission-console__branch/)
  assert.match(commissionCss, /@media/)
  assert.match(builder, /CommissionPayouts-C8fCkOtW\.js/)
  assert.match(builder, /CommissionPayouts\.css/)
})

test('Dated pending commission respects employee, dates and branch', async () => {
  const bill = (amount, status = 'approved', paid_at = null) => ({ amount, paid_at, bill: { status, branches: { key: 'chill' } } })
  const records = {
    commission_distributions: [bill('29187'), bill(4000, 'cancelled'), bill(2000, 'rejected'), bill(500, 'approved', '2026-11-12')],
    garage_technician_hourly_commissions: [{ amount: 10000, paid_at: null, branches: { key: 'garage' } }],
  }
  const filters = []
  const supabase = {
    from(table) {
      return {
        select() { return this },
        is() { return this },
        order() { return this },
        eq(column, value) { filters.push([table, column, value]); return this },
        gte(column, value) { filters.push([table, column, value]); return this },
        lt(column, value) { filters.push([table, column, value]); return this },
        async range() { return { data: records[table], error: null } },
      }
    },
  }
  const { distributions, hourlyCommissions } = await loadCommissionEntries(supabase, '2026-11-01', '2026-11-26', 'greyson')
  assert.ok(filters.some(([table, column, value]) => table === 'commission_distributions' && column === 'user_id' && value === 'greyson'))
  assert.ok(filters.some(([table, column, value]) => table === 'garage_technician_hourly_commissions' && column === 'staff_id' && value === 'greyson'))
  assert.ok(filters.some(([, column, value]) => column === 'created_at' && value === '2026-11-26T17:00:00.000Z'))
  assert.deepEqual(summarizePendingCommission(distributions, hourlyCommissions, 'chill'), { bills: 1, hours: 0, amount: 29187 })
  assert.deepEqual(summarizePendingCommission(distributions, hourlyCommissions), { bills: 1, hours: 1, amount: 39187 })
})

test('Profile commission requests include older unpaid work and payout history from all branches', async () => {
  const supabase = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async request => {
      const { pathname, searchParams: filters } = new URL(request)
      assert.equal(filters.has('branches.key'), false)
      assert.equal(filters.has('bill.branches.key'), false)
      assert.equal(filters.has('created_at'), false)
      assert.equal(filters.has('period_end'), false)

      if (pathname.endsWith('/commission_distributions')) {
        assert.equal(filters.get('user_id'), 'eq.staff-1')
        assert.equal(filters.get('paid_at'), 'is.null')
        assert.equal(filters.get('reversed_at'), 'is.null')
        return Response.json([
          { amount: '1500', created_at: '2026-08-01', bill: { status: 'approved', branches: { key: 'chill' } } },
          { amount: 700, bill: { status: 'cancelled' } },
        ])
      }

      assert.equal(filters.get('staff_id'), 'eq.staff-1')
      if (pathname.endsWith('/garage_technician_hourly_commissions')) {
        assert.equal(filters.get('paid_at'), 'is.null')
        return Response.json([{ amount: 10000, period_end: '2026-09-01', branches: { key: 'garage' } }])
      }

      assert.equal(pathname, '/rest/v1/commission_payouts')
      assert.equal(filters.has('paid_at'), false)
      assert.equal(filters.has('acknowledged_at'), false)
      return Response.json([{ total_amount: 8000, paid_at: '2026-07-01' }])
    } },
  })

  const { distributions, hourlyCommissions } = await loadCommissionEntries(supabase, undefined, undefined, 'staff-1', { allTime: true, pendingOnly: true })
  assert.deepEqual(summarizePendingCommission(distributions, hourlyCommissions), { bills: 1, hours: 1, amount: 11500 })
  const payouts = await loadCommissionPayoutHistory(supabase, undefined, undefined, { staffId: 'staff-1', allTime: true })
  assert.deepEqual(payouts, [{ total_amount: 8000, paid_at: '2026-07-01' }])
})

test('SABINAGISA all-time view preserves the dated view and existing filters', () => {
  assert.match(commission, /useState\(\`\$\{today\.slice\(0, 7\)\}-01\`\)/)
  assert.match(commission, /const \[useAllTime, setUseAllTime\] = useState\(false\)/)
  assert.match(commission, /const isSabinagisa = isOwner && branchFilter === sabinagisaBranchKey/)
  assert.match(commission, /\{isSabinagisa && <button[^>]+aria-pressed=\{allTime\}/)
  for (const label of ['วันที่เริ่ม', 'วันที่สิ้นสุด', 'สาขา', 'สถานะ', 'เรียงลำดับ']) {
    assert.ok(commission.includes(`aria-label="${label}"`))
  }
})

test('SABINAGISA all-time data retains paid and unpaid older bills and paginates within the branch', async () => {
  const bill = { status: 'approved', branches: { key: 'chill' } }
  const paidPage = Array.from({ length: 500 }, (_, index) => ({
    id: `paid-${index}`, created_at: '2026-10-01T00:00:00Z', paid_at: '2026-11-01T00:00:00Z', amount: 100, bill,
  }))
  const oldPending = { id: 'old-pending', created_at: '2026-08-01T00:00:00Z', paid_at: null, amount: 1500, bill }
  const offsets = []
  const supabase = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async request => {
      const url = new URL(request)
      assert.equal(url.pathname, '/rest/v1/commission_distributions')
      assert.equal(url.searchParams.get('bill.branches.key'), 'eq.chill')
      assert.equal(url.searchParams.get('reversed_at'), 'is.null')
      assert.equal(url.searchParams.get('order'), 'created_at.desc,id.asc')
      assert.equal(url.searchParams.has('created_at'), false)
      assert.equal(url.searchParams.has('paid_at'), false)
      const offset = url.searchParams.get('offset')
      offsets.push(offset)
      return Response.json(offset === '0' ? paidPage : [
        oldPending,
        { ...oldPending, id: 'cancelled', bill: { ...bill, status: 'cancelled' } },
        { ...oldPending, id: 'rejected', bill: { ...bill, status: 'rejected' } },
      ])
    } },
  })
  const distributions = await loadAllTimeBranchCommission(supabase, 'chill')
  assert.deepEqual(offsets, ['0', '500'])
  assert.deepEqual(distributions, [...paidPage, oldPending])
  assert.deepEqual(summarizePendingCommission(distributions, [], 'chill'), { bills: 1, hours: 0, amount: 1500 })
})

test('All-time payout history stays in SABINAGISA while standard history keeps Bangkok date boundaries', async () => {
  const requests = []
  const supabase = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false },
    global: { fetch: async request => {
      const url = new URL(request)
      assert.equal(url.pathname, '/rest/v1/commission_payouts')
      requests.push(url.searchParams)
      return Response.json([])
    } },
  })
  await loadCommissionPayoutHistory(supabase, '2026-11-01', '2026-11-29', { branchKey: 'chill', allTime: true })
  await loadCommissionPayoutHistory(supabase, '2026-11-01', '2026-11-29', { staffId: 'staff-1' })
  assert.equal(requests[0].get('branches.key'), 'eq.chill')
  assert.match(requests[0].get('select'), /branches:branch_id!inner\(/)
  assert.equal(requests[0].has('paid_at'), false)
  assert.equal(requests[1].has('branches.key'), false)
  assert.equal(requests[1].get('staff_id'), 'eq.staff-1')
  assert.deepEqual(requests[1].getAll('paid_at'), ['gte.2026-10-31T17:00:00.000Z', 'lt.2026-11-29T17:00:00.000Z'])
})

test('Stock dashboard uses Lucide-only icons with unified 48px KPI containers', () => {
  assert.match(stock, /function MetricIcon\(/)
  for (const icon of ['PackageOpen', 'Boxes', 'TriangleAlert', 'PackageX', 'Coins', 'ClipboardCheck', 'Plus', 'Search', 'ListFilter', 'Minus', 'ChevronRight']) {
    assert.match(stock, new RegExp(`\\b${icon}\\b`))
  }
  assert.match(stock, /ยังไม่มีต้นทุนต่อหน่วยในระบบ/)
  assert.match(stock, /value="—"/)
  assert.match(stockCss, /flex:0 0 48px;height:48px/)
  assert.match(stockCss, /rgba\(249,115,22,\.12\)/)
  assert.match(builder, /stockOutputFiles\[0\]\.text/)
})

test('Expenses uses consistent Lucide icon mapping and KPI styling', () => {
  assert.match(expenses, /function ExpenseMetric\(/)
  for (const icon of ['WalletCards', 'Wallet', 'CalendarDays', 'ReceiptText', 'ChartPie', 'Store', 'Search', 'CalendarRange', 'Tags', 'ListFilter', 'ArrowUpDown', 'Download', 'Plus', 'Eye', 'Pencil', 'Trash2', 'CircleCheck', 'Clock3', 'CircleX']) {
    assert.match(expenses, new RegExp(`\\b${icon}\\b`))
  }
  assert.match(expenses, /<ExpenseMetric Icon=\{Wallet\}/)
  assert.match(expenses, /<ExpenseMetric Icon=\{CalendarDays\}/)
  assert.match(expenses, /<ExpenseMetric Icon=\{ReceiptText\}/)
  assert.match(expenses, /<ExpenseMetric Icon=\{ChartPie\}/)
  assert.match(expenses, /<ExpenseMetric Icon=\{Store\}/)
  assert.match(expenses, /from 'lucide-react'/)
  assert.match(builder, /expenses-react-runtime\.js/)
  assert.match(builder, /bundle: true/)
  assert.match(expensesCss, /flex: 0 0 48px/)
  assert.match(expenses, /strokeWidth=\{2\}/)
})

test('Daily closing dashboard summarizes live operations and keeps close-day persistence disabled', () => {
  assert.match(dailySummary, /from 'lucide-react'/)
  assert.match(dailySummary, /from '\.\.\/lib\/supabase'/)
  for (const label of ['รายได้รวม', 'จำนวนบิล', 'ค่าใช้จ่าย', 'ค่าคอมมิชชัน', 'สุทธิวันนี้', 'กระทบยอดเงินสด', 'รายการเคลื่อนไหววันนี้', 'แจ้งเตือนสต็อก']) {
    assert.ok(dailySummary.includes(label), `missing dashboard section: ${label}`)
  }
  assert.match(dailySummary, /fetchLedgerBefore\(start\)/)
  assert.match(dailySummary, /disabled title="หน้าปิดวันยังไม่บันทึกลงระบบ"/)
  assert.match(builder, /DailySummary-OhyJk4lZ\.js/)
  assert.match(builder, /DailySummary\.css/)
  assert.match(dailySummaryCss, /daily-closing__equation/)
  assert.match(dailySummaryCss, /@media \(max-width: 680px\)/)
  assert.match(dailySummary, /daily-closing__calendar-popover/)
  assert.match(dailySummary, /calendarMonth\.toLocaleDateString\('th-TH'/)
  assert.match(dailySummary, /setDateFrom\(''\)/)
  assert.match(dailySummary, /dateFrom, dateTo, staff, isOwner/)
  assert.match(dailySummary, /is-in-range/)
  assert.match(dailySummaryCss, /daily-closing__calendar-grid/)
  assert.doesNotMatch(dailySummary, /<input type="date"/)
})

test('workspace navigation slides in and pushes page content without overlapping it', () => {
  assert.match(builder, /ghost:toggle-sidebar/)
  assert.match(builder, /sidebar-scrim/)
  assert.match(builder, /is-drawer-open/)
  assert.match(builder, /app-header__menu-toggle/)
  assert.match(builder, /flex:0 0 0!important/)
  assert.match(builder, /flex-basis:228px!important/)
  assert.match(builder, /\.sidebar-scrim\{display:none!important\}/)
})

test('workspace pages use full desktop width and scale key dashboard content for large screens', () => {
  assert.match(builder, /const fullWidthWorkspaceCss = `/)
  assert.match(builder, /\.workspace-topline,\.app-header,\.page-enter\{box-sizing:border-box;max-width:none!important;width:100%!important\}/)
  assert.match(builder, /\.page-enter\{margin:0!important\}/)
  assert.match(builder, /@media\(min-width:1500px\)/)
  for (const selector of ['.stock-layout', '.stock-table td', '.expenses-metric__value', '.expenses-table td', '.dashboard-hero']) {
    assert.ok(builder.includes(selector), `missing large-screen sizing for ${selector}`)
  }
  assert.match(builder, /fullWidthWorkspaceCss/)
})

test('Garage and SABINAGISA POS heroes use separate branch-specific artwork', () => {
  assert.match(builder, /pos-hero--garage/)
  assert.match(builder, /pos-hero--sabinagisa/)
  assert.match(builder, /dashboard-garage-v1\.png/)
  assert.match(builder, /dashboard-sabinagisa-v1\.png/)
  assert.match(builder, /cp\(garageArtwork, path\.join\(versionedRoot, 'dashboard-garage-v1\.png'\)\)/)
})

test('Kitchen Mini uses the supplied SABINAGISA mascot for each live order state', async () => {
  for (const asset of ['kitchen-idle.webp', 'kitchen-new.webp', 'kitchen-cooking.webp', 'kitchen-ready.webp', 'kitchen-avatar.webp']) {
    await readFile(new URL(`../public/assets/sabinagisa/${asset}`, import.meta.url))
    if (asset !== 'kitchen-avatar.webp') assert.ok(builder.includes(asset), `missing Kitchen Mini mascot asset ${asset}`)
  }
  for (const copy of ['ยังไม่มีออเดอร์เข้าครัว', 'มีออเดอร์ใหม่เข้าครัว', 'กำลังทำอาหาร', 'ออเดอร์พร้อมเสิร์ฟ', 'กรุณานำออเดอร์ไปเสิร์ฟ']) {
    assert.ok(builder.includes(copy), `missing Kitchen Mini state copy: ${copy}`)
  }
  assert.match(builder, /kitchen_status==="received"\)\?"new"/)
  assert.match(builder, /kitchen_status==="ready"\)\?"ready"/)
  assert.match(builder, /kitchen_status==="preparing"\)\?"cooking"/)
  assert.match(builder, /object-fit:contain/)
  assert.match(builder, /@media\(max-width:650px\).*sabinagisa-pos-inbox__state-mascot/s)
  assert.match(builder, /prefers-reduced-motion:reduce/)
  assert.match(builder, /sabinagisa-pos-inbox__avatar/)
  assert.match(builder, /sabinagisa-pos-inbox__avatar\{height:86px/)
  assert.match(builder, /src:"\/assets\/sabinagisa\/kitchen-idle\.webp",alt:"",className:"sabinagisa-pos-inbox__avatar"/)
  assert.match(builder, /aria-label":"Kitchen Mini · "/)
  assert.match(builder, /stateAwareKitchenMini\.includes\('♨ Kitchen Mini'\)/)
  assert.match(builder, /function dragStart\(event\)\{dragRef\.current=/)
  assert.match(builder, /onDragStart:event=>event\.preventDefault\(\),draggable:!1/)
  assert.match(builder, /className:"sabinagisa-pos-inbox__avatar",draggable:!1/)
  assert.match(builder, /-webkit-user-drag:none/)
  assert.match(builder, /sabinagisa-pos-inbox__state-banner\{column-gap:16px;display:grid/)
  assert.match(builder, /sabinagisa-pos-inbox__list\{gap:10px;grid-template-columns:minmax\(0,1fr\)!important/)
  assert.match(builder, /sabinagisa-pos-inbox__order\{align-items:start;column-gap:16px;display:grid/)
  assert.match(builder, /display:none!important;background-image:none!important/)
})
