import Link from 'next/link';
import Image from 'next/image';
import { Truck, Package, MapPin, Shield, HeadphonesIcon } from 'lucide-react';

const highlights = [
  { icon: Truck, text: 'Doorstep pickup & delivery nationwide' },
  { icon: Package, text: 'Real-time parcel tracking at every step' },
  { icon: MapPin, text: 'Coverage across all 64 districts of Bangladesh' },
  { icon: Shield, text: 'Insured & secure handling of your shipments' },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[calc(100vh-4rem)] grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between p-10 relative overflow-hidden bg-gradient-to-br from-pn-700 via-pn-600 to-pn-700 text-white">
        <div className="absolute inset-0 opacity-[0.06]">
          <svg className="w-full h-full" viewBox="0 0 800 800" preserveAspectRatio="none">
            <path d="M0,400 C250,150 550,650 800,300 L800,800 L0,800 Z" fill="white" />
          </svg>
        </div>
        <div className="relative">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="rounded-xl bg-white px-4 py-2.5 shadow-sm">
              <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={132} height={42} priority />
            </span>
          </Link>
        </div>
        <div className="relative">
          <h2 className="text-3xl xl:text-4xl font-bold leading-tight mb-6">
            Bangladesh&apos;s fastest way to send parcels
          </h2>
          <ul className="space-y-4">
            {highlights.map((h) => (
              <li key={h.text} className="flex items-center gap-3 text-pn-100">
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0 border border-white/10">
                  <h.icon className="h-4 w-4" />
                </div>
                <span className="text-sm">{h.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex items-center gap-2 text-sm text-pn-200">
          <HeadphonesIcon className="h-4 w-4" />
          24/7 customer support &middot; 09612-123456
        </div>
      </div>

      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </div>
  );
}
