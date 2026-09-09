import { Link, useLocation } from "wouter"
import { cn } from "@/lib/utils"
import { LayoutDashboard, MessageSquareText, ShoppingCart, Star, Users, Settings, Radio } from "lucide-react"

const navItems = [
  { href: "/", label: "Дашборд", icon: LayoutDashboard },
  { href: "/orders", label: "Замовлення", icon: ShoppingCart },
  { href: "/users", label: "Користувачі", icon: Users },
  { href: "/reviews", label: "Відгуки", icon: MessageSquareText },
  { href: "/settings", label: "Налаштування", icon: Settings },
  { href: "/broadcast", label: "Розсилка", icon: Radio },
]

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation()

  return (
    <div className="flex min-h-[100dvh] w-full flex-col md:flex-row bg-background text-foreground">
      {/* Sidebar for Desktop */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-border/50 bg-card/80 backdrop-blur-xl">
        <div className="flex h-20 items-center px-5 border-b border-border/50">
          <div className="flex items-center gap-3 font-sans font-extrabold tracking-tight text-xl">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-red-500 to-red-800 text-white shadow-lg shadow-red-600/25">
              <Star className="h-6 w-6 fill-current" />
            </span>
            <span>
              <span className="block text-foreground">Зірки</span>
              <span className="block text-[10px] font-bold uppercase tracking-[0.25em] text-primary">Admin · Бот 2</span>
            </span>
          </div>
        </div>
        <nav className="flex-1 overflow-auto py-6 px-4">
          <ul className="flex flex-col gap-2">
            {navItems.map((item) => {
              const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href))
              return (
                <li key={item.href}>
                  <Link 
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-all duration-200",
                      isActive 
                        ? "bg-primary text-primary-foreground shadow-md shadow-primary/20 scale-[1.02]" 
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <item.icon className="h-5 w-5" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        <div className="p-6 border-t border-border/50 mt-auto">
          <div className="text-xs text-muted-foreground/60 text-center font-mono font-medium tracking-wider uppercase">
            Зірки · Бот 2
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background relative pb-20 md:pb-0">
        <div className="absolute inset-0 pointer-events-none opacity-40 mix-blend-soft-light bg-[radial-gradient(circle_at_top_right,var(--color-primary),transparent_30%),radial-gradient(circle_at_bottom_left,var(--color-secondary),transparent_30%)]" />
        <header className="relative z-20 flex h-16 items-center border-b border-border/60 bg-black/75 px-4 backdrop-blur-xl md:hidden">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-red-500 to-red-800 text-white shadow-lg shadow-red-600/20">
              <Star className="h-5 w-5 fill-current" />
            </span>
            <div className="leading-none">
              <div className="text-base font-extrabold tracking-tight">Зірки</div>
              <div className="mt-1 text-[9px] font-bold uppercase tracking-[0.22em] text-primary">Admin · Бот 2</div>
            </div>
          </div>
        </header>
        <div className="flex-1 overflow-auto p-4 sm:p-6 md:p-8 relative z-10">
          <div className="mx-auto max-w-5xl w-full animate-slide-up">
            {children}
          </div>
        </div>
      </main>

      {/* Bottom Navigation for Mobile */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around bg-card/90 backdrop-blur-xl border-t border-border/50 pb-safe shadow-[0_-10px_40px_-10px_rgba(0,0,0,0.05)]">
        {navItems.map((item) => {
          const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href))
          return (
            <Link 
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center w-full py-3 px-1 gap-1 transition-all duration-200",
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <div className={cn(
                "p-1.5 rounded-full transition-all duration-300",
                isActive ? "bg-primary/15 scale-110" : ""
              )}>
                <item.icon className={cn("h-5 w-5", isActive ? "stroke-[2.5]" : "stroke-2")} />
              </div>
              <span className={cn(
                "text-[10px] font-semibold tracking-wide transition-all",
                isActive ? "opacity-100" : "opacity-70"
              )}>
                {item.label}
              </span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
