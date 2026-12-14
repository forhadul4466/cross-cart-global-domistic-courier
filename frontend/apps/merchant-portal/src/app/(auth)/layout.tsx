import { Package, Truck, ShieldCheck, MapPin, BarChart3 } from 'lucide-react';

const features = [
  { icon: Package, title: 'Ship nationwide', desc: 'Send parcels across Bangladesh with reliable delivery times.' },
  { icon: Truck, title: 'Doorstep pickups', desc: 'Schedule a rider to collect parcels from your location.' },
  { icon: ShieldCheck, title: 'Secure COD handling', desc: 'Collect and settle cash-on-delivery payments safely.' },
  { icon: BarChart3, title: 'Real-time tracking', desc: 'Follow every parcel from pickup to delivery, live.' },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-white">
      <div className="relative hidden w-1/2 overflow-hidden bg-ink-900 lg:block">
        <div className="absolute inset-0 bg-gradient-to-br from-brand-700 via-brand-600 to-brand-800" />
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-400/20 blur-3xl" />

        <div className="relative flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-white px-3 py-2 shadow-lg">
              <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="h-8 w-auto" />
            </span>
            <p className="text-xs text-white/60">Merchant Portal</p>
          </div>

          <div className="max-w-md">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-white/90">
              <MapPin className="h-3.5 w-3.5" />
              Bangladesh-wide logistics
            </p>
            <h1 className="text-3xl font-bold leading-tight text-white">
              Grow your business with smarter deliveries.
            </h1>
            <p className="mt-3 text-white/70">
              Create parcels, schedule pickups, and track every shipment from one dashboard.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur">
                <f.icon className="mb-3 h-5 w-5 text-white/90" />
                <p className="text-sm font-semibold text-white">{f.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-white/60">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex w-full flex-col lg:w-1/2">
        <div className="flex items-center gap-3 p-6 lg:hidden">
          <img src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" className="h-9 w-auto" />
          <p className="text-xs text-ink-500">Merchant Portal</p>
        </div>

        <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-md">{children}</div>
        </div>

        <p className="pb-6 text-center text-xs text-ink-400">
          &copy; {new Date().getFullYear()} Cross Cart Bangladesh. All rights reserved.
        </p>
      </div>
    </div>
  );
}
