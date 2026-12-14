import Link from 'next/link';

export default function TermsPage() {
  return (
    <div className="container-custom py-16 max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-8">Terms of Service</h1>
      <div className="prose max-w-none text-slate-600 space-y-6">
        <p>By using Cross Cart Local Courier (&apos;Cross Cart&apos;), you agree to these terms of service.</p>
        <h2 className="text-xl font-bold text-navy-900">1. Definitions</h2>
        <p>&quot;Cross Cart&quot; refers to Cross Cart Local Courier, its officers, agents, and affiliates. &quot;User&quot; refers to any customer, merchant, rider, or visitor using this platform.</p>
        <h2 className="text-xl font-bold text-navy-900">2. User Accounts</h2>
        <p>You are responsible for maintaining the confidentiality of your account credentials. You agree to accept responsibility for all activities that occur under your account.</p>
        <h2 className="text-xl font-bold text-navy-900">3. Shipment Rules</h2>
        <p>Users may not ship items that are illegal, prohibited, or restricted. All shipments must be properly declared. Cross Cart reserves the right to refuse any shipment.</p>
        <h2 className="text-xl font-bold text-navy-900">4. Payment &amp; COD</h2>
        <p>COD amounts are collected by riders and deposited to Cross Cart. Settlement is processed according to merchant agreements. All fees are disclosed at time of booking.</p>
        <h2 className="text-xl font-bold text-navy-900">5. Liability</h2>
        <p>Cross Cart is liable for lost or damaged shipments as per our terms and insurance policy. We are not liable for delays caused by force majeure or government actions.</p>
        <h2 className="text-xl font-bold text-navy-900">6. Data &amp; Privacy</h2>
        <p>We collect and process personal data as described in our Privacy Policy. We implement appropriate security measures to protect your data.</p>
        <h2 className="text-xl font-bold text-navy-900">7. Changes</h2>
        <p>We may modify these terms at any time. Continued use of the platform constitutes acceptance of updated terms.</p>
        <h2 className="text-xl font-bold text-navy-900">8. Governing Law</h2>
        <p>These terms are governed by the laws of Bangladesh.</p>
      </div>
      <div className="mt-8">
        <Link href="/" className="btn-primary">Back to Home</Link>
      </div>
    </div>
  );
}