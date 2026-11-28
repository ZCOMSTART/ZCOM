import { Roboto } from "next/font/google";
import "./globals.css";

const roboto = Roboto({ weight: ["300", "600"], subsets: ["latin", "latin-ext"] });

export const metadata = {
  title: "ZCOM",
  description: "Share what matters to you.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={roboto.className}>
      <body>{children}</body>
    </html>
  );
}
