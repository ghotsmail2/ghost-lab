import { fetchAllPages } from './fetchAllPages.js'

const fields = 'id,description,amount,status,category,created_at,paid_at,branch_id,branches:branch_id(key,name)'

export async function loadDailyExpenses(client, branches, scope, start, end) {
  const restaurant = branches.find(branch => branch.key === 'chill')
  // Keep the existing created-at report for all other branches.
  let other = client.from('expenses').select(fields)
    .gte('created_at', start).lte('created_at', end)
    .order('created_at', { ascending: false })
  if (scope) other = other.eq('branch_id', scope)
  if (!restaurant) return other

  other = other.or(`branch_id.neq.${restaurant.id},branch_id.is.null`)
  const nextDay = new Date(Date.parse(end) + 1).toISOString()
  const paid = client.from('expenses').select(fields)
    .eq('branch_id', restaurant.id).eq('status', 'paid')
    .or(`and(paid_at.gte.${start},paid_at.lt.${nextDay}),and(paid_at.is.null,created_at.gte.${start},created_at.lt.${nextDay})`)
    .order('created_at', { ascending: false }).order('id')
  const [otherResult, restaurantRows] = await Promise.all([
    scope === restaurant.id ? Promise.resolve({ data: [], error: null }) : other,
    fetchAllPages(paid),
  ])
  return {
    data: [...(otherResult.data || []), ...restaurantRows.map(row => ({
      ...row,
      restaurant_paid_date: row.paid_at || row.created_at,
    }))],
    error: otherResult.error,
  }
}
