import Header from "@/components/Header"

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="home-scroll">
      <Header landing />
      <main>{children}</main>
    </div>
  )
}
