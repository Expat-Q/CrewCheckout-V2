import './styles.css'
export const metadata = {
  title: 'CrewCheckout • Group payments',
  description: 'Create one group checkout on Stellar testnet.',
  robots: 'noindex, nofollow',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
