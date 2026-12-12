import type { Metadata, Viewport } from 'next';
import './fonts.css';

export const metadata: Metadata = {
  title: 'One World, One Dream',
  description: 'Share last night\'s dream on a 3D globe and find who, anywhere in the world, dreamt the same.'
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#060a1f' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
