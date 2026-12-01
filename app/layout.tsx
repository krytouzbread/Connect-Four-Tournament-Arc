import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {title:"Crumb Cup — Connect Four Tournament",description:"A cozy home for competitive Connect Four."};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
