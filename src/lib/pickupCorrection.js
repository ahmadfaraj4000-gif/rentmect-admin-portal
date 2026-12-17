// Staff can see the rental snapshot and audit history. The separate signature
// archive is renter-only, so verify the copy against its database attestation.
export async function pickupCorrection(client, rental, summary = false) {
  const {data: events, error} = await client.from('rental_audit_events')
    .select('id,user_id,event_type,event_payload,created_at').eq('rental_id', rental.id)
    .in('event_type', ['original_vehicle_correction', 'vehicle_correction_note', 'original_agreement_verified'])
    .order('created_at', {ascending:false})
  if (error) throw error
  const change = events.find(row => row.event_type === 'original_vehicle_correction')
  const note = events.find(row => row.event_type === 'vehicle_correction_note')
  const verification = events.find(row => row.event_type === 'original_agreement_verified')
  const proof = verification?.event_payload
  const info = change?.event_payload
  if (!info?.correction || !note || !proof?.signature_id ||
      proof.signature_id !== note.event_payload?.original_signature_id ||
      proof.correction_id !== change.id || proof.vehicle_id !== info.vehicle_id ||
      proof.previous_vehicle_id !== info.previous_vehicle_id ||
      proof.previous_vehicle_id === proof.vehicle_id ||
      !(Date.parse(proof.signed_at) <= Date.parse(change.created_at) &&
        Date.parse(change.created_at) <= Date.parse(note.created_at) &&
        Date.parse(note.created_at) <= Date.parse(verification.created_at))) return null
  if (summary) {
    const {data, error} = await client.from('rentals').select('vehicle_id,user_id,agreement_hash')
      .eq('id',rental.id).eq('agreement_signed',false).single()
    if (error) throw error
    rental = {...rental,...data}
  }
  if (!proof.agreement_hash || proof.agreement_hash !== rental.agreement_hash ||
      proof.vehicle_id !== rental.vehicle_id || !rental.user_id ||
      verification.user_id !== rental.user_id) return null
  if (summary) return {signed_at:proof.signed_at}
  if (!rental.agreement_snapshot) return null
  const bytes = new TextEncoder().encode(rental.agreement_snapshot)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hash = Array.from(digest, byte => byte.toString(16).padStart(2,'0')).join('')
  if (hash !== proof.document_sha256) return null
  return {signed_at:proof.signed_at, agreement_snapshot:rental.agreement_snapshot}
}
