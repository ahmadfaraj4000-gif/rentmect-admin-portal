import React, { useState } from 'react';

export default function ExtensionReview({ request, rental, packet, vehicles, onClose, onDecide, onReview, onOpen, onUpload, onSend, onCheckout, onRecord, onCancelApproval, money, formatRentalDate, coverageLabel, useDialogFocus }) {
  const ref = useDialogFocus(onClose);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rate, setRate] = useState(String(request.agreed_daily_rate ?? ''));
  const sameVehicle = request.request_kind === 'same_vehicle_extension';
  const approved = request.status === 'approved_pending_payment';
  const insured = packet?.status === 'approved';
  const replacement = vehicles.find(v => v.id === request.replacement_vehicle_id);
  const expired = request.payment_due_at && Date.parse(request.payment_due_at) <= Date.now();
  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { setError(err.message || 'Please refresh the rental and try again.'); }
    finally { setBusy(false); }
  }
  return <div className="admin-modal-backdrop rental-amendment-backdrop">
    <section ref={ref} className="admin-modal rental-amendment-modal extension-review" role="dialog" aria-modal="true" aria-label="Extension request">
      <header className="admin-modal-header">
        <div><strong>{approved ? 'Extension payment' : 'Review extension'}</strong>
          <span>{rental.vehicles?.name} · {rental.profiles?.full_name}</span></div>
        <button type="button" disabled={busy} onClick={onClose}>Close</button>
      </header>
      <div className="rental-amendment-scroll">
        <p>Current return · {formatRentalDate(rental.return_date, rental.return_time)}</p>
        <p><strong>Requested return · {formatRentalDate(request.requested_return_date, request.requested_return_time)}</strong></p>
        {replacement && <p>Switch to {replacement.name}</p>}
        {request.customer_note && <p>{request.customer_note}</p>}
        <fieldset disabled={busy} className="rental-amendment-grid">
          <legend>Extension insurance · {insured ? 'Approved' : packet ? 'Review required' : 'Missing'}</legend>
          {packet?.documents.map(doc => <button type="button" key={doc.id} onClick={() => run(() => onOpen(doc))}>Open {coverageLabel(doc.insurance_coverage_type)}</button>)}
          {onUpload && <button type="button" onClick={onUpload}>{packet ? 'Replace insurance' : 'Add insurance'}</button>}
          {packet && !insured && <button type="button" onClick={() => run(() => onReview(packet.representative.id, 'approved'))}>Approve insurance packet</button>}
        </fieldset>
        {!insured && <p role="alert">Review and approve the complete insurance packet before proceeding.</p>}
        {approved ? <>
          <p><strong>{money(request.extension_total_amount)} due</strong> {request.payment_due_at && 'by ' + new Date(request.payment_due_at).toLocaleString('en-US',{timeZone:'America/New_York'}) + ' ET'}</p>
          <p>Payment activates the requested return time. Collect here or let the customer pay online.</p>
          {!rental.agreement_signed && <p role="alert">The customer must sign the updated agreement before payment.</p>}
          {expired && <p role="alert">This online payment window has expired.</p>}
          <div className="row-actions extension-payment-actions">
            <button className="approve" disabled={busy || !insured || expired} onClick={() => run(onCheckout)}>Take payment with Stripe</button>
            <button disabled={busy || !insured || expired} onClick={onSend}>Send payment link</button>
            <button disabled={busy || !insured} onClick={() => run(onRecord)}>Record external payment</button>
            <button className="reject" disabled={busy} onClick={() => run(onCancelApproval)}>Cancel approved extension</button>
          </div>
        </> : <>
          {sameVehicle && <label className="field-label">Agreed daily rate
            <input type="number" min="0" step="0.01" max="100000" value={rate} disabled={busy} onChange={event => setRate(event.target.value)} />
          </label>}
          <p>Confirm the price before sending the approval. The current return stays in effect until payment.</p>
        </>}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      {!approved && <footer className="rental-amendment-actions">
        <button disabled={busy} onClick={() => run(() => onDecide(false))}>Deny</button>
        <button className="primary-btn" disabled={busy || !insured || (sameVehicle && !rate.trim())} onClick={() => run(() => onDecide(true, rate))}>Approve extension</button>
      </footer>}
    </section>
  </div>;
}
