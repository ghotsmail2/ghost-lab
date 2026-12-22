// A shift can cross midnight. Completion or cancellation closes an order.
export const kitchenStates = ['received', 'preparing', 'ready']
export const billStates = ['pending_approval', 'approved', 'paid']

// Older open orders stay accessible, but do not trigger fresh-order alerts.
export function activeSince(now = Date.now()) {
  return new Date(now - 24 * 60 * 60 * 1000).toISOString()
}

export function splitQueue(rows, now = Date.now()) {
  const cutoff = Date.parse(activeSince(now))
  const active = [], older = []
  for (const row of rows) {
    const target = Date.parse(row.created_at) < cutoff ? older : active
    target.push(row)
  }
  return { active, older }
}

export async function loadChillQueue(client) {
  const orders = []
  const pageSize = 500
  while (true) {
    const { data, error, count } = await client.from('bills')
      .select('id,bill_number,staff_id,order_type,table_number,kitchen_status,notes,created_at,branches!inner(key),bill_items(service_id,name_snapshot,price_snapshot,item_note)', { count: 'exact' })
      .eq('branches.key', 'chill')
      .in('kitchen_status', kitchenStates)
      .in('status', billStates)
      .order('created_at').order('id')
      .range(orders.length, orders.length + pageSize - 1)
    if (error) throw error
    if (!data?.length) break
    orders.push(...data)
    if (count == null ? data.length < pageSize : orders.length >= count) break
  }
  return orders
}
