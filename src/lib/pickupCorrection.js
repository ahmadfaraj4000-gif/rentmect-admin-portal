// Only display a historical signature with its own archived signing snapshot.
export async function pickupCorrection(client, rental, summary = false) {
  const {data: events, error} = await client.from('rental_audit_events')
    .select('event_type,event_payload,created_at').eq('rental_id', rental.id)
    .in('event_type', ['original_vehicle_correction', 'vehicle_correction_note'])
    .order('created_at', {ascending:false})
  if (error) throw error
  const change = events.find(row => row.event_type === 'original_vehicle_correction')
  const note = events.find(row => row.event_type === 'vehicle_correction_note')
  const info = change?.event_payload
  const id = note?.event_payload?.original_signature_id
  if (!id || !info?.correction) return null
  if (summary) {
    const {data, error} = await client.from('rentals').select('vehicle_id,user_id,agreement_hash')
      .eq('id',rental.id).eq('agreement_signed',false).single()
    if (error) throw error
    if (!data?.agreement_hash) return null
    rental = {...rental,...data}
  }
  if (info.vehicle_id !== rental.vehicle_id ||
      info.previous_vehicle_id === rental.vehicle_id || note.created_at < change.created_at) return null

  const {data: original, error: issue} = await client.from('rental_signatures')
    .select(summary ? 'signed_at,agreement_hash' : 'signed_at,signature_name,agreement_snapshot,agreement_hash')
    .eq('rental_id', rental.id).eq('user_id', rental.user_id)
    .eq('vehicle_id', info.previous_vehicle_id).eq('id', id).single()
  if (issue) throw issue
  if (!original?.signed_at || (!summary && (!original.agreement_snapshot ||
      original.agreement_snapshot !== rental.agreement_snapshot)) ||
      original.agreement_hash !== rental.agreement_hash ||
      Date.parse(original.signed_at) > Date.parse(change.created_at)) return null
  return original
}
