import type { Metadata } from "next";
import { Sarabun } from "next/font/google";
import "./globals.css";
import NavbarLayoutWrapper from "@/components/navbar_layout_wrapper"; 
import { AuthProvider } from "@/services/AuthContext";
import { OwnerDataProvider } from "@/services/OwnerDataContext";

const sarabun = Sarabun({
  weight: ["300", "400", "500", "600", "700"],
  subsets: ["latin", "thai"],
  variable: "--font-sarabun",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Owner Web - Smart Washer Management",
  description: "ระบบจัดการเครื่องซักผ้าและหอพัก",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${sarabun.variable} font-sans h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <link 
          rel="stylesheet" 
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" 
        />
      </head>
      <body className={`${sarabun.className} min-h-full flex flex-col`} suppressHydrationWarning>
        <AuthProvider>
          <OwnerDataProvider>
            <NavbarLayoutWrapper>
              {children}
            </NavbarLayoutWrapper>
          </OwnerDataProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
