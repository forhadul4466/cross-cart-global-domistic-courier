import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <div className="container-custom py-16 max-w-4xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-8">Privacy Policy</h1>
      <div className="prose max-w-none text-slate-600 space-y-6">
        <p>Last updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
        <h2 className="text-xl font-bold text-navy-900">1. Information We Collect</h2>
        <p>We collect personal information (name, phone, email, address) for shipment purposes, delivery details, and communication.</p>
        <h2 className="text-xl font-bold text-navy-900">2. GPS Location Data</h2>
        <p>Riders may share GPS location during active deliveries for tracking purposes. This data is used only for operational purposes and is not exposed publicly.</p>
        <h2 className="text-xl font-bold text-navy-900">3. Use of Data</h2>
        <p>Your data is used to process shipments, provide customer support, improve our services, and communicate status updates.</p>
        <h2 className="text-xl font-bold text-navy-900">4. Sharing</h2>
        <p>We do not sell your personal data. We may share information with service providers (SMS, email, map services) as necessary for operations.</p>
        <h2 className="text-xl font-bold text-navy-900">5. Data Retention</h2>
        <p>We retain shipment data for the period necessary to fulfill legal obligations and resolve disputes.</p>
        <h2 className="text-xl font-bold text-navy-900">6. Your Rights</h2>
        <p>You may request access, correction, or deletion of your personal data. Contact support@crosscart.com.bd.</p>
        <h2 className="text-xl font-bold text-navy-900">7. Security</h2>
        <p>We implement industry-standard security measures including encryption, access controls, and audit logging.</p>
        <h2 className="text-xl font-bold text-navy-900">8. Cookies</h2>
        <p>We use cookies to improve your experience. You can manage cookie preferences in your browser settings.</p>
        <h2 className="text-xl font-bold text-navy-900">9. Children</h2>
        <p>Our platform is not intended for users under 18 years of age.</p>
        <h2 className="text-xl font-bold text-navy-900">10. Contact</h2>
        <p>Questions about this policy: privacy@crosscart.com.bd</p>
      </div>
      <div className="mt-8">
        <Link href="/" className="btn-primary">Back to Home</Link>
      </div>
    </div>
  );
}