import { useEffect as useClosingEffect, useState as useClosingState } from 'react'
import { bangkokDateKey, shiftBangkokDateKey } from '../lib/bangkokDate.js'

const money = value => `¥${Number(value ?? 0).toLocaleString()}`
const financeRole = role => ['owner', 'god', 'ceo', 'accountant'].includes(role)

export default function SabinagisaWeeklyClosing({ supabase, range, staff, onRangeChange }) {
  const [report, setReport] = useClosingState(null)
  const [counted, setCounted] = useClosingState('')
  const [note, setNote] = useClosingState('')
  const [error, setError] = useClosingState('')
  const [loading, setLoading] = useClosingState(true)
  const [saving, setSaving] = useClosingState(false)
  const [revision, setRevision] = useClosingState(0)
  const owner = ['owner', 'god'].includes(staff?.role)
  const { start, end } = range
  useClosingEffect(() => {
    let active = true
    setReport(null)
    setCounted('')
    setNote('')
    setError('')
    if (!start || !end || !financeRole(staff?.role)) {
      setLoading(false)
      return
    }
    setLoading(true)
    supabase.rpc('get_sabinagisa_weekly_preview', { p_start: start, p_end: end })
      .then(({ data, error }) => {
        if (!active) return
        if (error) setError(error.message)
        else setReport(data)
      }).catch(error => { if (active) setError(error.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [supabase, start, end, staff?.id, staff?.role, revision])

  if (!financeRole(staff?.role)) return null
  const currentReport = report?.period_start === start && report?.period_end === end ? report : null
  const closed = currentReport?.existing_closing
  const canClose = owner && currentReport && !closed && !currentReport.overlapping
    && end < bangkokDateKey() && counted !== '' && Number.isSafeInteger(Number(counted))
    && Number(counted) >= 0 && !saving && !loading

  function previousWeek() {
    const today = bangkokDateKey()
    const weekday = new Date(today + 'T12:00:00Z').getUTCDay()
    const monday = shiftBangkokDateKey(today, -((weekday + 6) % 7) - 7)
    onRangeChange({ start: monday, end: shiftBangkokDateKey(monday, 6) })
  }

  async function closePeriod() {
    if (!canClose || !window.confirm(`ยืนยันปิดรอบ SABINAGISA วันที่ ${start} ถึง ${end}? ยอดที่นับได้ ${money(counted)}`)) return
    setSaving(true)
    setError('')
    try {
      const { error } = await supabase.rpc('close_sabinagisa_weekly_period', {
        p_start: start, p_end: end, p_counted_cash: Number(counted), p_note: note.trim() || null,
      })
      if (error) throw error
      setRevision(value => value + 1)
    } catch (error) {
      setError(error.message)
    } finally { setSaving(false) }
  }

  const metrics = [
    ['เงินยกมา', 'opening_cash_balance'], ['ยอดขาย', 'sales_total'],
    ['ค่าใช้จ่ายที่จ่ายแล้ว', 'expense_total'], ['ค่าคอมที่เกิด', 'commission_generated'],
    ['ค่าคอมที่จ่ายแล้ว', 'commission_paid'], ['ค่าคอมค้างจ่าย', 'commission_pending'],
    ['กองกลางเปลี่ยนแปลง', 'expected_net_change'], ['กองกลางตามบัญชี', 'closing_cash_balance'],
  ]
  return <section className="panel" style={{ marginTop: 14, padding: 18 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <div><h2 style={{ fontSize: 16 }}>ปิดรอบ SABINAGISA</h2><small>{start} — {end}</small></div>
      <button type="button" className="btn" onClick={previousWeek}>เลือกสัปดาห์ที่แล้ว</button>
    </div>
    {loading && <p>กำลังตรวจยอด…</p>}
    {error && <p role="alert" style={{ color: '#f18b92' }}>{error}</p>}
    {currentReport && <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(145px,1fr))', gap: 8, marginTop: 14 }}>
        {metrics.map(([label, key]) => <div key={key} style={{ padding: 12, border: '1px solid var(--line)', borderRadius: 8 }}>
          <small>{label}</small><b className="font-mono" style={{ display: 'block', marginTop: 6 }}>{money(currentReport[key])}</b>
        </div>)}
      </div>
      {closed ? <p style={{ color: '#84d6a8' }}>✓ ปิดรอบแล้ว · นับจริง {money(closed.counted_cash)} · ส่วนต่าง {money(closed.discrepancy)}</p>
        : currentReport.overlapping ? <p>ช่วงวันที่นี้ทับซ้อนกับรอบที่ปิดแล้ว</p>
        : owner && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 14 }}>
          <label>ยอดเงินในเกมที่นับได้ <input className="input" inputMode="numeric" value={counted} onChange={event => setCounted(event.target.value.replace(/[^0-9]/g, ''))} /></label>
          <label>หมายเหตุ <input className="input" value={note} onChange={event => setNote(event.target.value)} /></label>
          <span>ส่วนต่าง {counted === '' ? '—' : money(Number(counted) - currentReport.closing_cash_balance)}</span>
          <button type="button" className="btn btn-primary" disabled={!canClose} onClick={closePeriod}>{saving ? 'กำลังบันทึก…' : 'ยืนยันปิดรอบร้านอาหาร'}</button>
          {end >= bangkokDateKey() && <small>ปิดรอบได้เมื่อสิ้นสุดช่วงวันที่แล้ว</small>}
        </div>}
    </div>}
  </section>
}
