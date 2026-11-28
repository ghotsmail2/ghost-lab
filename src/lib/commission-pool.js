export const GARAGE_TECHNICIAN_ROLES = new Set(['head_mechanic', 'mechanic', 'mechanic_trainee'])
export const GARAGE_HOURLY_COMMISSION_ROLES = new Set([...GARAGE_TECHNICIAN_ROLES, 'ceo'])

export function classifyGarageCommissionClockIn(clockIn) {
  const at = clockIn instanceof Date ? clockIn : new Date(clockIn)
  if (Number.isNaN(at.getTime())) throw new TypeError('clockIn must be a valid timestamp')
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok', hour: '2-digit', hourCycle: 'h23',
  }).format(at))
  const period = hour >= 18 && hour < 23 ? 'peak' : 'normal'
  return { period, amount: period === 'peak' ? 15_000 : 10_000 }
}

// Route the restaurant pool separately from the garage and individual rates.
export function commissionPolicyForEmployee(branchKey, role) {
  if (branchKey === 'chill') return 'sabinagisa_commission_pool'
  if (branchKey === 'garage' && GARAGE_TECHNICIAN_ROLES.has(role)) return 'garage_technician_clock_in'
  return 'branch_individual'
}

export function calculateSabinagisaCommissionPool(branchKey, billTotal, at = new Date()) {
  if (branchKey !== 'chill') return { base: 0, amount: 0, isPeak: false }

  const total = Math.max(0, Number(billTotal) || 0)
  let basePool
  if (total <= 1_600) {
    basePool = total * 3 / 8
  } else if (total <= 2_400) {
    basePool = 600 + (total - 1_600) / 2
  } else {
    basePool = Math.min(6_000, total * 5 / 12)
  }
  const bangkokHour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(at))
  const isPeak = bangkokHour >= 18 || bangkokHour < 6

  return { base: Math.round(basePool), amount: Math.round(basePool * (isPeak ? 1.25 : 1)), isPeak }
}
