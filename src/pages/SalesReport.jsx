import { useEffect, useMemo, useState } from 'react'
import Metric from './SummaryMetric.jsx'
import { CalendarDays, ChevronDown, Coins, FileText, Package, Percent, ReceiptText, Users, Wallet } from 'lucide-react'

const money = amount => '¥' + amount.toLocaleString('th-TH', { maximumFractionDigits: 2 })
const time = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })
const day = date => date.toISOString().slice(0, 10)

function period(option) {
  const today = new Date(Date.now() + 7 * 3600000)
  const end = day(today)
  if (option === 'สัปดาห์นี้') today.setUTCDate(today.getUTCDate() - (today.getUTCDay() + 6) % 7)
  if (option === 'เดือนนี้') today.setUTCDate(1)
  return { option, start: day(today), end }
}

async function pages(query, active) {
  const rows = []
  while (active()) {
    const { data, error } = await query().range(rows.length, rows.length + 499)
    if (error) throw error
    if (!data.length) break
    rows.push(...data)
  }
  return rows
}

async function loadSales(supabase, start, end, branch, active) {
  const until = new Date(Date.parse(end + 'T00:00:00+07:00') + 86400000).toISOString()
  const bills = await pages(() => {
    const query = supabase.from('bills')
      .select('id,bill_number,total,commission,created_at,staff_id,staff:staff_id(name_en),branch_id,branches:branch_id(name)')
      .in('status', ['approved', 'paid']).gte('created_at', start + 'T00:00:00+07:00').lt('created_at', until)
      .order('created_at', { ascending: false }).order('id')
    return branch ? query.eq('branch_id', branch) : query
  }, active)
  const byId = new Map(bills.map(bill => [bill.id, bill]))
  for (const bill of bills) bill.items = []
  for (let offset = 0; offset < bills.length && active(); offset += 80) {
    const ids = bills.slice(offset, offset + 80).map(bill => bill.id)
    const items = await pages(() => supabase.from('bill_items')
      .select('bill_id,name_snapshot,price_snapshot').in('bill_id', ids).order('id'), active)
    for (const item of items) byId.get(item.bill_id).items.push(item)
  }
  return bills
}

function summarize(bills) {
  const sellers = new Map()
  const products = new Map()
  let total = 0
  let commission = 0
  for (const bill of bills) {
    const amount = Number(bill.total)
    total += amount
    const billCommission = Number(bill.commission || 0)
    commission += billCommission
    const seller = sellers.get(bill.staff_id) || { name: bill.staff?.name_en || 'ไม่ระบุผู้ขาย', count: 0, amount: 0, commission: 0 }
    seller.count++
    seller.amount += amount
    seller.commission += billCommission
    sellers.set(bill.staff_id, seller)
    for (const item of bill.items) {
      const name = item.name_snapshot
      const product = products.get(name) || { name, count: 0, amount: 0 }
      product.count++
      product.amount += Number(item.price_snapshot)
      products.set(name, product)
    }
  }
  const sorted = map => [...map.values()].sort((a, b) => b.amount - a.amount)
  return { total, commission, sellers: sorted(sellers), products: sorted(products) }
}

function PanelHeading({ Icon, title, subtitle, count }) {
  return <header className="daily-closing__panel-heading">
    <span><Icon size={19} /><span><strong>{title}</strong><small>{subtitle}</small></span></span>
    <b>{count.toLocaleString()}</b>
  </header>
}

function Breakdown({ title, subtitle, label, rows, showCommission }) {
  return <section className="daily-closing__panel">
    <PanelHeading Icon={showCommission ? Users : Package} title={title} subtitle={subtitle} count={rows.length} />
    <table>
      <thead><tr><th>ชื่อ</th><th>{label}</th><th>ยอดขาย</th>{showCommission && <th>ค่าคอมของบิล</th>}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>
        <td>{row.name}</td><td>{row.count.toLocaleString()}</td><td>{money(row.amount)}</td>
        {showCommission && <td>{money(row.commission)}</td>}
      </tr>)}</tbody>
    </table>
  </section>
}

export default function SalesReport({ staff, supabase }) {
  const allBranches = ['god', 'owner'].includes(staff?.role)
  const [range, setRange] = useState(() => period('วันนี้'))
  const [selected, setSelected] = useState('')
  const [branches, setBranches] = useState([])
  const [bills, setBills] = useState(null)
  const [error, setError] = useState('')
  const { start, end, option } = range
  const branch = allBranches ? selected : staff?.primary_branch
  const valid = start && end && start <= end
  useEffect(() => {
    if (!allBranches) return
    let active = true
    supabase.from('branches').select('id,name').order('name').then(result => {
      if (active) setBranches(result.data || [])
    })
    return () => { active = false }
  }, [allBranches])
  useEffect(() => {
    setBills(null)
    setError('')
    if (!valid || (!allBranches && !branch)) return
    let active = true
    loadSales(supabase, start, end, branch, () => active).then(rows => {
      if (active) setBills(rows)
    }).catch(() => {
      if (active) setError('โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่')
    })
    return () => { active = false }
  }, [supabase, start, end, branch, allBranches, valid])
  const summary = useMemo(() => summarize(bills || []), [bills])
  return <main className="daily-closing sales-report">
    <header className="daily-closing__hero">
      <div className="daily-closing__brand">
        <span className="daily-closing__seal"><ReceiptText size={26} /></span>
        <div><small>GHOST GROUP · PRIVATE DESK</small><h1>สรุปยอดขาย</h1>
          <p>Sales Report · บิลที่อนุมัติหรือชำระแล้ว</p>
        </div>
      </div>
      <div className="sales-filters">
      <div className="sales-periods">
      {['วันนี้', 'สัปดาห์นี้', 'เดือนนี้', 'กำหนดเอง'].map(value =>
        <button key={value} aria-pressed={option === value} onClick={() =>
          setRange(value === 'กำหนดเอง' ? { ...range, option: value } : period(value))}>{value}</button>)}
      </div>
      <div className="sales-dates">
      <CalendarDays size={16} />
      {['start', 'end'].map(field => <label key={field}>
        {field === 'end' && <span>ถึง</span>}
        <input type="date" aria-label={field === 'start' ? 'ตั้งแต่วันที่' : 'ถึงวันที่'} value={range[field]}
          onChange={event => setRange({ ...range, option: 'กำหนดเอง', [field]: event.target.value })} />
      </label>)}
      </div>
      {allBranches && <select aria-label="สาขา" value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">ทุกสาขา</option>
        {branches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>}
      </div>
    </header>
    {!valid ? <p>กรุณาเลือกช่วงวันที่ให้ถูกต้อง</p> : !allBranches && !branch ? <p>บัญชีนี้ยังไม่ได้ระบุสาขา</p>
      : error || !bills ? <p role="status">{error || 'กำลังโหลดยอดขาย…'}</p> : <>
      <div className="daily-closing__metrics">
        <Metric Icon={Coins} label="ยอดขายสุทธิ" subtitle="Revenue" value={money(summary.total)} foot="หลังหักส่วนลด" tone="red" />
        <Metric Icon={FileText} label="จำนวนบิล" subtitle="Bills" value={bills.length.toLocaleString()} foot="ในช่วงที่เลือก" tone="slate" />
        <Metric Icon={Wallet} label="เฉลี่ยต่อบิล" subtitle="Average Bill" value={money(bills.length ? summary.total / bills.length : 0)} foot="ยอดสุทธิต่อบิล" tone="slate" />
        <Metric Icon={Percent} label="ค่าคอมมิชชัน" subtitle="Commission" value={money(summary.commission)} foot="รวมจากบิล" tone="gold" />
      </div>
      {bills.length === 0 ? <p>ไม่มีบิลที่อนุมัติหรือชำระแล้วในช่วงนี้</p> : <>
        <div className="sales-breakdown">
          <Breakdown title="สินค้าและบริการ" subtitle="ยอดก่อนส่วนลดท้ายบิล" label="ชิ้น" rows={summary.products} />
          <Breakdown title="ยอดตามผู้ขาย" subtitle="ยอดสุทธิและค่าคอมของบิลที่ขาย" label="บิล" rows={summary.sellers} showCommission />
        </div>
        <section className="daily-closing__panel">
          <PanelHeading Icon={ReceiptText} title="รายละเอียดบิล" subtitle="เรียงจากบิลล่าสุด" count={bills.length} />
          <div className="sales-bill-head"><span>เลขที่บิล</span><span>วันเวลา</span><span>สาขา</span><span>ผู้ขาย</span><span>ยอดสุทธิ</span><span>ค่าคอม</span></div>
          {bills.map(bill => <details key={bill.id}>
            <summary>
              <strong>{bill.bill_number}</strong>
              <span>{time.format(new Date(bill.created_at))}</span>
              <span>{bill.branches?.name}</span>
              <span>{bill.staff?.name_en || 'ไม่ระบุผู้ขาย'}</span>
              <strong>{money(Number(bill.total))}</strong>
              <span className="sales-commission">{money(Number(bill.commission || 0))}</span>
              <ChevronDown size={16} />
            </summary>
            {bill.items.length ? <Breakdown title="รายการในบิล" subtitle="ก่อนส่วนลดท้ายบิล" label="ชิ้น" rows={summarize([bill]).products} />
              : <p>ไม่มีข้อมูลรายการในบิลนี้</p>}
          </details>)}
        </section>
      </>}
    </>}
  </main>
}
