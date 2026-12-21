import type { Metadata, Viewport } from "next";
import { Inter, Roboto_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { AppFrame } from "@/components/app-frame";
import { PwaServiceWorkerRegister } from "@/components/pwa-service-worker-register";
import { ProfileProvider } from "@/contexts/profile-context";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeProfileSync } from "@/components/theme-profile-sync";
import { AlexandraChatProvider } from "@/components/alexandra/alexandra-chat-provider";
import { AlexandraPageProvider } from "@/contexts/alexandra-page-context";
import { TourProvider } from "@/contexts/tour-context";
import { FormToastProvider } from "@/contexts/form-toast-context";
import { ContactTabsProvider } from "@/contexts/contact-tabs-context";
import { StaffAliasesProvider } from "@/contexts/staff-aliases-context";
import { ListDisplayProvider } from "@/components/providers/list-display-provider";
import { LIST_DISPLAY_PREFS_INIT_SCRIPT } from "@/lib/list-display-prefs";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "greek"],
  weight: ["300", "400", "500", "600", "700"],
});

const geistMono = Roboto_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  applicationName: "Καραγκούνης CRM",
  title: { default: "Καραγκούνης CRM", template: "%s · KK CRM" },
  description: "Political Campaign HQ",
  manifest: "/manifest.json",
  formatDetection: { telephone: false },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "KK CRM",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#080D1A",
  colorScheme: "dark light",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="el"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${geistMono.variable} h-full min-h-full min-h-[100dvh] w-full min-w-full max-w-none antialiased`}
    >
      <body
        className="m-0 flex min-h-full min-h-screen min-h-[100dvh] min-h-[-webkit-fill-available] w-full min-w-full flex-col overflow-x-hidden p-0 text-[var(--text-primary)] leading-[1.6]"
        suppressHydrationWarning
      >
        <Script id="crm-theme-init" strategy="beforeInteractive">
          {`(function(){try{var t=localStorage.getItem('crm-theme');document.documentElement.setAttribute('data-theme',(t==='light'||t==='dark')?t:'dark');}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`}
        </Script>
        <Script id="crm-list-prefs-init" strategy="beforeInteractive">
          {LIST_DISPLAY_PREFS_INIT_SCRIPT}
        </Script>
        <div className="crm-root flex min-h-screen min-h-[100dvh] w-full min-w-full max-w-none flex-1 flex-col overflow-x-hidden bg-[#080D1A]">
          <PwaServiceWorkerRegister />
          <ThemeProvider>
            <FormToastProvider>
              <ProfileProvider>
                <ListDisplayProvider>
                  <ThemeProfileSync />
                  <AlexandraPageProvider>
                    <TourProvider>
                      <AlexandraChatProvider>
                        <ContactTabsProvider>
                          <StaffAliasesProvider>
                            <AppFrame>{children}</AppFrame>
                          </StaffAliasesProvider>
                        </ContactTabsProvider>
                      </AlexandraChatProvider>
                    </TourProvider>
                  </AlexandraPageProvider>
                </ListDisplayProvider>
              </ProfileProvider>
            </FormToastProvider>
          </ThemeProvider>
        </div>
      </body>
    </html>
  );
}
