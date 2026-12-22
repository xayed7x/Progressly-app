import { manrope, hindSiliguri } from "./fonts";
import "./globals.css";
import Providers from "./Providers";
import { AuthProvider } from '@/components/AuthProvider';
import { ServiceWorkerRegister } from './_components/ServiceWorkerRegister';
import { THEME_INIT_SCRIPT, THEME_COLORS } from '@/lib/theme';

// Default SEO / Open Graph tags live in metadata.ts so individual pages (e.g. /invite/[code])
// can override them. A client component cannot export metadata, hence this layout is a server component.
export { metadata } from './metadata';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${hindSiliguri.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <meta name="theme-color" content={THEME_COLORS.light} media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content={THEME_COLORS.dark} media="(prefers-color-scheme: dark)" />
        {/* Runs before first paint: sets html.light / html.dark from the saved choice or the system. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link id="my-manifest-link" rel="manifest" href="/manifest.json" />
        {/* Google Search Console Verification */}
        <meta name="google-site-verification" content="hWY_M3uBePeRTT9uESKKM-lIlLHCvF7-9tluj1sB_Jw" />
        {/* Structured Data for SEO */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              "name": "Progressly",
              "applicationCategory": "ProductivityApplication",
              "operatingSystem": "Any",
              "description": "Progressly helps achievers track their 24 hours, plan better, and progress toward their goals. The AI-powered productivity app for time tracking, daily planning, and progress monitoring.",
              "url": "https://progressly-app.vercel.app",
              "author": {
                "@type": "Organization",
                "name": "Progressly Team"
              },
              "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD"
              },
              "aggregateRating": {
                "@type": "AggregateRating",
                "ratingValue": "4.8",
                "ratingCount": "150"
              },
              "featureList": [
                "AI-powered time tracking",
                "Goal setting and progress monitoring", 
                "Beautiful analytics dashboard",
                "Progressive Web App (PWA)",
                "Offline functionality",
                "Cross-platform compatibility"
              ]
            })
          }}
        />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink">
        <ServiceWorkerRegister />
        <AuthProvider>
          <Providers>{children}</Providers>
        </AuthProvider>
      </body>
    </html>
  );
}
