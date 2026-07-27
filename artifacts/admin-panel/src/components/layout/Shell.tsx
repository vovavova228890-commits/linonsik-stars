import { Link, useLocation } from "wouter"
import { cn } from "@/lib/utils"
import { LayoutDashboard, ShoppingCart, Users, Settings, Radio } from "lucide-react"

const navItems = [
  { href: "/", label: "Дашборд", icon: LayoutDashboard },
  { href: "/orders", label: "Замовлення", icon: ShoppingCart },
  { href: "/users", label: "Користувачі", icon: Users },
  { href: "/settings", label: "Налаштування", icon: Settings },
  { href: "/broadcast", label: "Розсилка", icon: Radio },
]

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation()

  return (
    <div className="flex min-h-[100dvh] w-full flex-col md:flex-row bg-background text-foreground">
      {/* Sidebar */}
      <aside className="w-full md:w-64 shrink-0 flex flex-col border-b md:border-b-0 md:border-r border-border bg-card">
        <div className="flex h-14 items-center px-6 border-b border-border">
          <div className="flex items-center gap-2 font-mono font-bold tracking-tight text-lg">
            <span className="text-primary text-xl">⭐</span>
            <span>LinonsikStars</span>
          </div>
        </div>
        <nav className="flex-1 overflow-auto py-4">
          <ul className="flex flex-col gap-1 px-3">
            {navItems.map((item) => {
              const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href))
              return (
                <li key={item.href}>
                  <Link 
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="p-4 border-t border-border mt-auto">
          <div className="text-xs text-muted-foreground text-center font-mono">
            v1.0.0
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background">
        <div className="flex-1 overflow-auto p-4 md:p-8">
          <div className="mx-auto max-w-6xl w-full">
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}
