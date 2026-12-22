import type { Metadata } from "next";

export const metadata: Metadata = {
  // Basic SEO Meta Tags
  title: {
    default: "Progressly - Study every day. Fill 100 squares.",
    template: "%s | Progressly"
  },
  description: "Progressly helps students study every day: set a daily target, time your subjects, keep a 100-day streak and study with friends.",
  keywords: [
    "study tracker",
    "study timer",
    "study streak",
    "exam preparation",
    "study with friends",
    "progressly",
    "daily study target",
    "student app",
    "PWA"
  ],

  authors: [{ name: "Progressly Team" }],
  creator: "Progressly",
  publisher: "Progressly",
  
  // Canonical URL and robots
  metadataBase: new URL("https://progressly-app.vercel.app"),
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },

  // Open Graph Tags for Social Sharing
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://progressly-app.vercel.app",
    title: "Progressly - Study every day. Fill 100 squares.",
    description: "Progressly helps students study every day: set a daily target, time your subjects, keep a 100-day streak and study with friends.",
    siteName: "Progressly",
    images: [
      {
        url: "/images/logo.png",
        width: 1200,
        height: 630,
        alt: "Progressly - Study every day. Fill 100 squares.",
      },
    ],
  },

  // Twitter Card Tags
  twitter: {
    card: "summary_large_image",
    title: "Progressly - Study every day. Fill 100 squares.",
    description: "Progressly helps students study every day: set a daily target, time your subjects, keep a 100-day streak and study with friends.",
    images: ["/images/logo.png"],
    creator: "@xayed007",
    site: "@xayed007",
  },

  // PWA and Mobile App Meta Tags
  appleWebApp: {
    title: "Progressly",
    capable: true,
    statusBarStyle: "default",
  },
  
  // Additional Meta Tags
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "default",
    "application-name": "Progressly",
    "msapplication-TileColor": "#000000",
    "msapplication-config": "/browserconfig.xml",
    "format-detection": "telephone=no",
    "apple-mobile-web-app-title": "Progressly",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#000000",
};