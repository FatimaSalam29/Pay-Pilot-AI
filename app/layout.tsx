import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayPilot AI - Smart Invoicing & Financial Management",
  description:
    "AI-powered invoicing and payment management platform engineered for freelancers, independent professionals, and small businesses.",
  keywords: ["invoicing", "freelance", "AI invoice generator", "payments", "PayPal", "financial dashboard"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased text-slate-900 bg-slate-50">
        <div className="min-h-screen flex flex-col">{children}</div>
      </body>
    </html>
  );
}
