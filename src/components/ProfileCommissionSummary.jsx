import React, { useEffect, useState } from 'react'
import { loadCommissionEntries, loadCommissionPayoutHistory, summarizePendingCommission } from '../lib/commission-payouts.js'

export default function ProfileCommissionSummary({ supabase, staffId, attendanceId }) {
  const [result, setResult] = useState(null)
  const scope = `${staffId}:${attendanceId || ''}`

  useEffect(() => {
    if (!staffId) return
    let active = true
    setResult(null)
    Promise.allSettled([
      loadCommissionEntries(supabase, undefined, undefined, staffId, { allTime: true, pendingOnly: true })
        .then(({ distributions, hourlyCommissions }) => summarizePendingCommission(distributions, hourlyCommissions)),
      loadCommissionPayoutHistory(supabase, undefined, undefined, { staffId, allTime: true })
        .then(payouts => payouts.reduce((sum, payout) => sum + Number(payout.total_amount || 0), 0)),
    ]).then(([pending, paid]) => {
      if (!active) return
      for (const outcome of [pending, paid]) {
        if (outcome.status === 'rejected') console.error('[Ghost Lab] Profile commission data failed to load:', outcome.reason)
      }
      setResult({ scope, pending, paid })
    })
    return () => { active = false }
  }, [supabase, staffId, scope])

  const current = result?.scope === scope ? result : null
  const pending = current?.pending.value

  return (
    <>
      <div className="panel">
        <div style={{ fontSize: 11, color: 'var(--ghost-gray)', marginBottom: 8 }}>ค่าคอมค้างทั้งหมด</div>
        <div aria-live="polite">
          {pending ? <>
            <div className="font-mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--blood)' }}>¥{pending.amount.toLocaleString()}</div>
            <div style={{ fontSize: 11, color: 'var(--ghost-gray)', marginTop: 6 }}>{pending.bills} บิล · {pending.hours} ชั่วโมง</div>
          </> : <div style={{ fontSize: 12 }}>{current ? 'โหลดค่าคอมค้างไม่สำเร็จ' : 'กำลังโหลด…'}</div>}
        </div>
      </div>
      <div className="panel">
        <div style={{ fontSize: 11, color: 'var(--ghost-gray)', marginBottom: 8 }}>ค่าคอมจ่ายแล้วสะสม · TOTAL PAID</div>
        <div aria-live="polite">
          {current?.paid.status === 'fulfilled'
            ? <div className="font-mono" style={{ fontSize: 22, fontWeight: 700 }}>¥{current.paid.value.toLocaleString()}</div>
            : <div style={{ fontSize: 12 }}>{current ? 'โหลดค่าคอมจ่ายแล้วไม่สำเร็จ' : 'กำลังโหลด…'}</div>}
        </div>
      </div>
    </>
  )
}
