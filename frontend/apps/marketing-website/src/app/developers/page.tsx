import Link from 'next/link';
import CTASection from '@/components/CTASection';
import CodeBlock from '@/components/CodeBlock';
import {
  Package, PackagePlus, Search, Ruler, Tags, Webhook, Banknote, RotateCcw, ShieldCheck,
  KeyRound, UserRoundPlus, Terminal, ArrowRight, ArrowUpRight,
  type LucideIcon,
} from 'lucide-react';

export const metadata = {
  title: 'Developers',
  description: 'Integrate Cross Cart delivery into your platform. Create parcels, track shipments, generate labels and receive real-time webhook updates with one REST API.',
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

type Facility = { title: string; description: string; icon: LucideIcon };

const facilities: Facility[] = [
  { title: 'Parcel creation & bulk upload', description: 'Create a single parcel or up to 100 parcels in one request. Perfect for e-commerce order sync.', icon: PackagePlus },
  { title: 'Real-time tracking', description: 'Public tracking endpoints that work without authentication. Share tracking links with your customers.', icon: Search },
  { title: 'Instant delivery quotes', description: 'Calculate delivery charges before you ship — weight, COD amount and zone-based pricing rules.', icon: Ruler },
  { title: 'Shipping labels', description: 'Generate printable barcode / QR labels with your own branding. Thermal label friendly (4×8 cm).', icon: Tags },
  { title: 'Webhooks', description: 'Get status updates pushed to your server the moment something changes — delivered, failed, returned and more.', icon: Webhook },
  { title: 'COD & settlements', description: 'Collect cash on delivery with transparent COD fees and 48-hour settlement to your bank account.', icon: Banknote },
  { title: 'Returns & proof of delivery', description: 'Request returns, download proof of delivery and read the full scan history of every parcel.', icon: RotateCcw },
  { title: 'Full parcel lifecycle', description: 'Update, cancel, change priority and follow every activity in a parcel\'s journey from pickup to delivery.', icon: Package },
];

const trackCurl = `curl -X GET "${API_BASE}/parcels/tracking/CC1A2B3C4D5E" \\
  -H "Accept: application/json"`;

const trackNode = `const res = await fetch("${API_BASE}/parcels/tracking/CC1A2B3C4D5E");
const body = await res.json();
console.log(body.data.parcel.status); // e.g. "OUT_FOR_DELIVERY"`;

const createCurl = `curl -X POST "${API_BASE}/parcels" \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "merchantOrderId": "ORDER-1024",
    "recipientName": "Rahim Uddin",
    "recipientPhone": "01712345678",
    "recipientAddress": "House 12, Road 5, Dhanmondi",
    "recipientCity": "Dhaka",
    "recipientDistrict": "Dhaka",
    "recipientDivision": "Dhaka",
    "weight": 0.5,
    "codAmount": 1200,
    "packageType": "MEDIUM_BOX",
    "priority": "EXPRESS"
  }'`;

const createNode = `const res = await fetch("${API_BASE}/parcels", {
  method: "POST",
  headers: {
    "Authorization": "Bearer YOUR_API_KEY",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    merchantOrderId: "ORDER-1024",
    recipientName: "Rahim Uddin",
    recipientPhone: "01712345678",
    recipientAddress: "House 12, Road 5, Dhanmondi",
    recipientCity: "Dhaka",
    recipientDistrict: "Dhaka",
    recipientDivision: "Dhaka",
    weight: 0.5,
    codAmount: 1200,
    packageType: "MEDIUM_BOX",
    priority: "EXPRESS",
  }),
});
const body = await res.json();
console.log(body.data.parcel.trackingNumber); // "CC..."`;

const envelope = `{
  "success": true,
  "message": "Parcel created successfully",
  "data": { "parcel": { "trackingNumber": "CC1A2B3C4D5E", "status": "CREATED" } },
  "timestamp": "2026-08-08T10:00:00.000Z"
}`;

const endpointGroups = [
  {
    group: 'Tracking (no authentication required)',
    rows: [
      ['GET', '/parcels/tracking/:trackingNumber', 'Track a parcel by tracking number'],
      ['GET', '/parcels/tracking/:trackingNumber/timeline', 'Human-readable tracking timeline'],
    ],
  },
  {
    group: 'Parcels',
    rows: [
      ['POST', '/parcels', 'Create a new parcel'],
      ['POST', '/parcels/bulk', 'Bulk create parcels (max 100)'],
      ['GET', '/parcels', 'List your parcels'],
      ['GET', '/parcels/:id', 'Get a single parcel'],
      ['PUT', '/parcels/:id', 'Update parcel details'],
      ['PUT', '/parcels/:id/priority', 'Change delivery priority'],
      ['POST', '/parcels/:id/cancel', 'Cancel a parcel'],
      ['POST', '/parcels/:id/label', 'Generate a shipping label'],
      ['POST', '/parcels/labels/bulk', 'Generate labels for multiple parcels'],
      ['GET', '/parcels/:id/pod', 'Proof of delivery'],
      ['GET', '/parcels/:id/scans', 'Barcode scan history'],
      ['GET', '/parcels/:id/activity', 'Full activity log'],
    ],
  },
  {
    group: 'Merchant',
    rows: [
      ['GET', '/merchants/:id/pricing/quote', 'Calculate a delivery quote (weight, COD, etc.)'],
      ['GET', '/merchants/:id/api-keys', 'List your API keys'],
      ['POST', '/merchants/:id/api-keys', 'Create an API key'],
      ['DELETE', '/merchants/:id/api-keys/:keyId', 'Revoke an API key'],
      ['GET', '/merchants/:id/webhooks', 'List your webhooks'],
      ['POST', '/merchants/:id/webhooks', 'Register a webhook endpoint'],
    ],
  },
];

const webhookEvents = [
  { event: 'parcel.created', note: 'A parcel has been created' },
  { event: 'parcel.pickup_scheduled', note: 'A pickup has been scheduled' },
  { event: 'parcel.picked_up', note: 'The parcel has been picked up' },
  { event: 'parcel.in_transit', note: 'The parcel is moving between hubs' },
  { event: 'parcel.delivered', note: 'Delivered to the recipient' },
  { event: 'parcel.failed', note: 'Delivery attempt failed' },
  { event: 'parcel.returned', note: 'Returned to the merchant' },
  { event: 'parcel.cancelled', note: 'The parcel was cancelled' },
];

const bestPractices = [
  { title: 'Keep keys server-side', description: 'Never expose your API key in browser or mobile code. Call the API from your backend only.' },
  { title: 'Use granular permissions', description: 'Issue keys with only the permissions you need — e.g. parcels:create and parcels:read for order sync.' },
  { title: 'Name your keys', description: 'Create a separate key per environment (Production, Staging) so you can revoke one without affecting others.' },
  { title: 'Revoke unused keys', description: 'Revoke a key immediately if it leaks or is no longer used — it takes effect at once.' },
  { title: 'Respect rate limits', description: 'Requests are rate limited. On exceeding the limit you receive a 429 response — back off and retry.' },
  { title: 'Verify webhook calls', description: 'Confirm webhook payloads with a secret before trusting them, and respond with a 2xx status quickly.' },
];

export default function DevelopersPage() {
  return (
    <>
      <section className="bg-navy-900 py-20">
        <div className="container-custom">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-primary-500/15 px-4 py-1.5 text-sm font-medium text-primary-300">
              <Terminal className="h-4 w-4" />
              Developer API
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl font-bold text-white font-display leading-tight">
              Build delivery into your platform with the Cross Cart API
            </h1>
            <p className="mt-5 text-lg text-white/70 max-w-2xl">
              Create parcels, track shipments, generate labels and receive real-time webhook
              updates from one REST API. Most integrations go live in under a day.
            </p>
            <div className="mt-9 flex flex-wrap gap-4">
              <a
                href="https://merchant.crosscart.com.bd"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary !bg-primary-500 hover:!bg-primary-400 !text-navy-900 !px-7 !py-3"
              >
                Open merchant account <ArrowUpRight className="h-4 w-4" />
              </a>
              <a
                href="#quick-start"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-7 py-3 font-semibold text-white transition-colors hover:border-primary-400 hover:text-primary-300"
              >
                See quick start
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-display">Everything you get</h2>
            <p className="mt-4 text-gray-600">One API to run your entire delivery operation — no matter which platform you build on.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {facilities.map((facility) => {
              const Icon = facility.icon;
              return (
                <div key={facility.title} className="rounded-xl border border-gray-100 bg-white p-6 shadow-card transition-shadow hover:shadow-card-hover">
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary-50">
                    <Icon className="h-5 w-5 text-primary-600" />
                  </div>
                  <h3 className="font-semibold text-gray-900">{facility.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">{facility.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="py-20 bg-slate-50">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-display">Get started in three steps</h2>
            <p className="mt-4 text-gray-600">You need a merchant account to generate an API key — it takes minutes to create.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="relative rounded-2xl border border-gray-100 bg-white p-8 shadow-card">
              <span className="absolute -top-4 left-8 flex h-9 w-9 items-center justify-center rounded-full bg-primary-600 font-display text-base font-bold text-white">1</span>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-navy-50">
                <UserRoundPlus className="h-6 w-6 text-navy-600" />
              </div>
              <h3 className="text-lg font-semibold text-navy-900">Create a merchant account</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                Sign up free at{' '}
                <a href="https://merchant.crosscart.com.bd" target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:text-primary-700 font-medium">
                  merchant.crosscart.com.bd
                </a>
                . Add your company details and get verified.
              </p>
            </div>
            <div className="relative rounded-2xl border border-gray-100 bg-white p-8 shadow-card">
              <span className="absolute -top-4 left-8 flex h-9 w-9 items-center justify-center rounded-full bg-primary-600 font-display text-base font-bold text-white">2</span>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-navy-50">
                <KeyRound className="h-6 w-6 text-navy-600" />
              </div>
              <h3 className="text-lg font-semibold text-navy-900">Generate an API key</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                Go to <span className="font-medium text-navy-900">Settings → API Keys</span>, click
                <span className="font-medium text-navy-900"> Generate</span>, name your key and choose
                its permissions (e.g. <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">parcels:create</code>).
              </p>
            </div>
            <div className="relative rounded-2xl border border-gray-100 bg-white p-8 shadow-card">
              <span className="absolute -top-4 left-8 flex h-9 w-9 items-center justify-center rounded-full bg-primary-600 font-display text-base font-bold text-white">3</span>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-navy-50">
                <Terminal className="h-6 w-6 text-navy-600" />
              </div>
              <h3 className="text-lg font-semibold text-navy-900">Start integrating</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">
                Call the API with your key. Create parcels, subscribe to webhooks and push everything
                live from your own platform.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white" id="quick-start">
        <div className="container-custom">
          <div className="grid lg:grid-cols-5 gap-12">
            <div className="lg:col-span-2">
              <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-display">Authentication & base URL</h2>
              <p className="mt-4 text-gray-600">
                All endpoints live under a single base URL. Every request except public tracking must
                include an <span className="font-medium text-navy-900">Authorization</span> header with your API key.
              </p>
              <dl className="mt-8 space-y-5">
                <div>
                  <dt className="text-sm font-semibold text-navy-900">Base URL</dt>
                  <dd className="mt-1 break-all font-mono text-sm text-gray-600">{API_BASE}</dd>
                </div>
                <div>
                  <dt className="text-sm font-semibold text-navy-900">Authentication</dt>
                  <dd className="mt-1 font-mono text-sm text-gray-600">Authorization: Bearer &lt;YOUR_API_KEY&gt;</dd>
                </div>
                <div>
                  <dt className="text-sm font-semibold text-navy-900">Response format</dt>
                  <dd className="mt-1 text-sm text-gray-600">
                    Every response uses a consistent envelope — check <span className="font-mono text-xs">success</span> and read the payload from <span className="font-mono text-xs">data</span>.
                  </dd>
                </div>
              </dl>
              <CodeBlock code={envelope} filename="response.json" />
              <div className="mt-8 rounded-xl border border-primary-200 bg-primary-50 p-5">
                <p className="flex items-start gap-3 text-sm text-primary-800">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                  <span>
                    Need a full API reference? Visit the interactive Swagger docs at{' '}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs">/docs</code> on the API host.
                  </span>
                </p>
              </div>
            </div>

            <div className="lg:col-span-3 space-y-8">
              <div>
                <h3 className="text-xl font-bold text-navy-900">1. Track a parcel <span className="text-sm font-medium text-gray-400">— no authentication required</span></h3>
                <p className="mb-4 mt-1 text-sm text-gray-600">Public endpoint. Great for your order pages and delivery status widgets.</p>
                <div className="space-y-4">
                  <CodeBlock code={trackCurl} filename="terminal" />
                  <CodeBlock code={trackNode} filename="track.mjs" />
                </div>
              </div>
              <div>
                <h3 className="text-xl font-bold text-navy-900">2. Create a parcel</h3>
                <p className="mb-4 mt-1 text-sm text-gray-600">
                  Create a delivery the moment an order is placed in your store. The response contains the tracking number.
                </p>
                <div className="space-y-4">
                  <CodeBlock code={createCurl} filename="terminal" />
                  <CodeBlock code={createNode} filename="create-parcel.mjs" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-slate-50">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-display">API endpoints</h2>
            <p className="mt-4 text-gray-600">The endpoints you will use most. Full request and response schemas are available in Swagger docs.</p>
          </div>
          <div className="space-y-10">
            {endpointGroups.map((group) => (
              <div key={group.group}>
                <h3 className="mb-4 text-lg font-bold text-navy-900">{group.group}</h3>
                <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-card">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 bg-slate-50 text-xs uppercase tracking-wider text-gray-500">
                          <th className="px-5 py-3 font-semibold">Method</th>
                          <th className="px-5 py-3 font-semibold">Endpoint</th>
                          <th className="px-5 py-3 font-semibold">Description</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map(([method, path, description]) => (
                          <tr key={method + path} className="border-b border-gray-50 last:border-0 hover:bg-slate-50/60">
                            <td className="px-5 py-3">
                              <span className={method === 'GET' ? 'method-badge' : 'method-badge method-badge-post'}>{method}</span>
                            </td>
                            <td className="px-5 py-3 font-mono text-xs text-gray-700 break-all">{path}</td>
                            <td className="px-5 py-3 text-gray-600">{description}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="grid lg:grid-cols-2 gap-12 items-start">
            <div>
              <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-display">Webhooks — real-time updates</h2>
              <p className="mt-4 text-gray-600">
                Don&apos;t poll. Register a webhook URL in <span className="font-medium text-navy-900">Settings → Webhooks</span> and Cross Cart
                will push a JSON payload to your endpoint every time a parcel changes status.
              </p>
              <CodeBlock
                code={`{
  "event": "parcel.delivered",
  "parcelId": "66a1b2c3d4e5f6a7b8c9d0e1",
  "trackingNumber": "CC1A2B3C4D5E",
  "status": "DELIVERED",
  "timestamp": "2026-08-08T10:00:00.000Z"
}`}
                filename="webhook-delivered.json"
              />
            </div>
            <div>
              <h3 className="mb-4 text-lg font-bold text-navy-900">Available events</h3>
              <div className="space-y-3">
                {webhookEvents.map((item) => (
                  <div key={item.event} className="flex items-center gap-4 rounded-xl border border-gray-100 bg-white p-4 shadow-card">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50">
                      <Webhook className="h-4 w-4 text-primary-600" />
                    </span>
                    <div>
                      <p className="font-mono text-sm font-semibold text-navy-900">{item.event}</p>
                      <p className="text-xs text-gray-500">{item.note}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-navy-900 py-20">
        <div className="container-custom">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-white font-display">Security best practices</h2>
            <p className="mt-4 text-white/60">Your API key is the key to your merchant account — protect it.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {bestPractices.map((item) => (
              <div key={item.title} className="rounded-xl border border-slate-700/60 bg-navy-800 p-6">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary-500/15">
                  <ShieldCheck className="h-5 w-5 text-primary-400" />
                </div>
                <h3 className="font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/60">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container-custom">
          <div className="rounded-2xl border border-primary-200 bg-primary-50/60 p-10 lg:p-14 text-center max-w-4xl mx-auto">
            <h2 className="text-3xl sm:text-4xl font-bold text-navy-900 font-display">Ready to build?</h2>
            <p className="mt-4 text-gray-600 max-w-xl mx-auto">
              Create your merchant account, generate an API key and ship your first parcel through the API today.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <a
                href="https://merchant.crosscart.com.bd"
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary !px-8 !py-3.5"
              >
                Create merchant account <ArrowUpRight className="h-4 w-4" />
              </a>
              <Link href="/contact" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-8 py-3.5 font-semibold text-navy-900 transition-colors hover:border-primary-500 hover:text-primary-600">
                Talk to our team <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <CTASection
        title="Start Shipping with Cross Cart Today"
        subtitle="Join 15,000+ merchants across Bangladesh. Sign up for free and get your first 10 deliveries at no cost."
        primaryLabel="Become a Merchant"
        primaryHref="/contact"
        secondaryLabel="View Pricing"
        secondaryHref="/pricing"
      />
    </>
  );
}
