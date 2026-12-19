export function LegalPage({ type }: { type: 'terms' | 'privacy' | 'refund' }) {
  return (
    <div className="card stack" style={{ maxWidth: 820, margin: '0 auto', padding: 28 }}>
      {type === 'terms' && (
        <>
          <h1 className="page-title">Terms of Service</h1>
          <p>Welcome to Akanksha Agree Tech (AAT). By booking tractors, drone services, farm machinery, drip irrigation kits, or agricultural inputs through AAT, you agree to these terms.</p>
          <h3>1. Marketplace Role &amp; Pricing</h3>
          <p>AAT connects farmers with verified equipment providers across Andhra Pradesh &amp; Telangana. For custom quotation requests, operations staff verify itemized quotes before releasing them to farmers.</p>
          <h3>2. Work Completion Verification</h3>
          <p>Each booking generates a unique 6-digit completion OTP for the farmer. Share this OTP with the provider only after inspecting completed work.</p>
          <h3>3. Safety &amp; Field Access</h3>
          <p>Farmers agree to provide safe field access and accurate acreage details. Drone operations follow DGCA guidelines and weather safety checks.</p>
        </>
      )}
      {type === 'privacy' && (
        <>
          <h1 className="page-title">Farmer Privacy Policy</h1>
          <p>We respect your privacy and collect only the data required to deliver mechanization services, drip surveys, store orders, and support.</p>
          <h3>Data We Collect</h3>
          <p>Mobile number for OTP authentication, farm parcel location &amp; acreage for provider matching, booking/order history, and uploaded crop photos for agronomist support.</p>
          <h3>Security Controls</h3>
          <p>Sensitive tokens and OTPs are protected using salted cryptographic hashes and encrypted at rest. Phone numbers are masked in application logs.</p>
        </>
      )}
      {type === 'refund' && (
        <>
          <h1 className="page-title">Cancellation &amp; Refund Policy</h1>
          <p>Bookings may be cancelled before work starts. Any prepaid online or wallet booking amount is refunded automatically to your AAT Wallet upon cancellation.</p>
          <p>For store order issues or damaged inputs, contact our toll-free helpline at 1800-180-1551 within 48 hours of delivery.</p>
        </>
      )}
    </div>
  );
}
