import { bangkokDateBounds } from './bangkokDate.js'
import { fetchAllPages } from './fetchAllPages.js'

function commissionDistributionQuery(supabase, branchKey) {
  const join = branchKey ? '!inner' : ''
  let query = supabase.from('commission_distributions')
    .select(`id,bill_id,user_id,user_name_snapshot,amount,commission_mode,commission_policy,commission_period,commission_attendance_id,created_at,paid_at,reversed_at,recipient:user_id(id,name_en,avatar_url),bill:bill_id${join}(id,bill_number,total,branch_id,commission,commission_policy,commission_period,commission_attendance_id,created_at,status,branches:branch_id${join}(id,key,name))`)
    .is('reversed_at', null)
    .order('created_at', { ascending: false }).order('id', { ascending: true })
  if (branchKey) query = query.eq('bill.branches.key', branchKey)
  return query
}

function isValidCommission(row) {
  return row.bill?.status !== 'rejected' && row.bill?.status !== 'cancelled'
}

export async function loadAllTimeBranchCommission(supabase, branchKey) {
  const rows = await fetchAllPages(commissionDistributionQuery(supabase, branchKey))
  return rows.filter(isValidCommission)
}

export async function loadCommissionEntries(supabase, dateFrom, dateTo, staffId, { allTime = false, pendingOnly = false } = {}) {
  let distributionQuery = commissionDistributionQuery(supabase)
  let hourlyQuery = supabase.from('garage_technician_hourly_commissions')
    .select('id,staff_id,branch_id,amount,period_start,period_end,paid_at,payout_id,staff:staff_id(id,name_en,avatar_url),branches:branch_id(id,key,name)')
    .order('period_end', { ascending: false }).order('id', { ascending: true })
  if (!allTime) {
    const { start, end } = bangkokDateBounds(dateFrom, dateTo)
    distributionQuery = distributionQuery.gte('created_at', start).lt('created_at', end)
    hourlyQuery = hourlyQuery.gte('period_end', start).lt('period_end', end)
  }
  if (pendingOnly) {
    distributionQuery = distributionQuery.is('paid_at', null)
    hourlyQuery = hourlyQuery.is('paid_at', null)
  }
  if (staffId) {
    distributionQuery = distributionQuery.eq('user_id', staffId)
    hourlyQuery = hourlyQuery.eq('staff_id', staffId)
  }
  const [distributions, hourlyCommissions] = await Promise.all([
    fetchAllPages(distributionQuery),
    fetchAllPages(hourlyQuery),
  ])
  return {
    distributions: distributions.filter(isValidCommission),
    hourlyCommissions,
  }
}

export function loadCommissionPayoutHistory(supabase, dateFrom, dateTo, { staffId, branchKey, allTime = false } = {}) {
  const join = branchKey ? '!inner' : ''
  let query = supabase.from('commission_payouts')
    .select(`*,staff:staff_id(id,name_en,avatar_url),branches:branch_id${join}(id,key,name),payer:paid_by(name_en)`)
    .order('paid_at', { ascending: false }).order('id', { ascending: true })
  if (!allTime) {
    const { start, end } = bangkokDateBounds(dateFrom, dateTo)
    query = query.gte('paid_at', start).lt('paid_at', end)
  }
  if (staffId) query = query.eq('staff_id', staffId)
  if (branchKey) query = query.eq('branches.key', branchKey)
  return fetchAllPages(query)
}

export function summarizePendingCommission(distributions, hourlyCommissions, branchKey = 'all') {
  const bills = distributions.filter(row => !row.paid_at && (branchKey === 'all' || branchKey === (row.bill?.branches?.key || 'shared')))
  const hours = hourlyCommissions.filter(row => !row.paid_at && (branchKey === 'all' || branchKey === (row.branches?.key || 'garage')))
  const sum = rows => rows.reduce((total, row) => total + Number(row.amount || 0), 0)
  return { bills: bills.length, hours: hours.length, amount: sum(bills) + sum(hours) }
}
