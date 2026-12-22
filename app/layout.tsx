import { Montserrat } from "next/font/google";
import Providers from "./providers";
import "./globals.css";

const font = Montserrat({ subsets: ["latin"] });

export const metadata = { title: "LendLoop", description: "Borrow what you need. Lend what you don't." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={font.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
