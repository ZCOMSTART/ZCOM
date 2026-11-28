import { Roboto } from "next/font/google";
import "./globals.css";

const roboto = Roboto({ subsets: ["latin", "latin-ext"] });

export const metadata = {
  title: "ZCOM — miejsce na Twoje myśli",
  description: "Dziel się tym, co dla Ciebie ważne.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="pl" className={roboto.className}>
      <body>{children}</body>
    </html>
  );
}
