import "./globals.css";

export const metadata = {
  title: "ZCOM — miejsce na Twoje myśli",
  description: "Dziel się tym, co dla Ciebie ważne.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
