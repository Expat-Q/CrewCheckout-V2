import './styles.css'
export const metadata = {
  title: 'CrewCheckout — Group Payments on Stellar',
  description:
    'One checkout. Multiple wallets. One complete payment. Let customers split orders across up to five Stellar wallets and settle 100% in USDC.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
