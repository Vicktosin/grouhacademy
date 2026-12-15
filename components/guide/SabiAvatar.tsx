// Sabi, the interns' guide: a friendly colleague who shows them what to do
// next. Drawn here as one small SVG, so it costs nothing to load.

export const GUIDE_NAME = "Sabi";

export default function SabiAvatar({ className = "h-12 w-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={`${GUIDE_NAME}, your guide`}>
      <circle cx="32" cy="32" r="32" fill="#E6F5E0" />
      {/* Shoulders and collar */}
      <path d="M12 64c1.5-11 9.5-17 20-17s18.5 6 20 17z" fill="#1C1D52" />
      <path d="M26 47.5 32 55l6-7.5c-1.9-.6-3.9-.9-6-.9s-4.1.3-6 .9z" fill="#ffffff" />
      {/* Neck */}
      <path d="M27.5 40h9v8.5c-1.4 1.6-2.9 2.4-4.5 2.4s-3.1-.8-4.5-2.4z" fill="#7A4A2A" />
      {/* Hair: a natural puff */}
      <circle cx="32" cy="15.5" r="9" fill="#2B1B12" />
      <ellipse cx="32" cy="27" rx="15" ry="13.5" fill="#2B1B12" />
      {/* Face */}
      <ellipse cx="32" cy="30.5" rx="11.5" ry="13" fill="#8D5A35" />
      {/* Ears and earrings */}
      <ellipse cx="20.3" cy="31" rx="2.2" ry="3" fill="#7A4A2A" />
      <ellipse cx="43.7" cy="31" rx="2.2" ry="3" fill="#7A4A2A" />
      <circle cx="20.3" cy="35.2" r="1.4" fill="#F5B82E" />
      <circle cx="43.7" cy="35.2" r="1.4" fill="#F5B82E" />
      {/* Hairline */}
      <path d="M20.5 26c2-6.5 6.5-9.5 11.5-9.5s9.5 3 11.5 9.5c-3.5-3-7.3-4.4-11.5-4.4S24 23 20.5 26z" fill="#2B1B12" />
      {/* Eyes, brows and smile */}
      <path d="M24.8 27.2c1.2-1 2.8-1.2 4.2-.5" stroke="#2B1B12" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <path d="M35 26.7c1.4-.7 3-.5 4.2.5" stroke="#2B1B12" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <circle cx="27" cy="30.6" r="1.6" fill="#1B120C" />
      <circle cx="37" cy="30.6" r="1.6" fill="#1B120C" />
      <circle cx="27.5" cy="30.1" r=".5" fill="#fff" />
      <circle cx="37.5" cy="30.1" r=".5" fill="#fff" />
      <ellipse cx="24.5" cy="35" rx="2" ry="1.2" fill="#C9724F" opacity=".45" />
      <ellipse cx="39.5" cy="35" rx="2" ry="1.2" fill="#C9724F" opacity=".45" />
      <path d="M27.3 36.3c2.9 3.1 6.5 3.1 9.4 0" stroke="#4A2412" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      {/* Headset in Sabirole green */}
      <path d="M19.2 31c0-9 5.8-14.6 12.8-14.6S44.8 22 44.8 31" stroke="#5FBB46" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <rect x="16.8" y="28.5" width="4.6" height="7" rx="2.3" fill="#5FBB46" />
      <path d="M19.4 35.5c0 3.5 3 5.5 7 5.5" stroke="#5FBB46" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <circle cx="27" cy="41" r="1.6" fill="#1C1D52" />
    </svg>
  );
}
