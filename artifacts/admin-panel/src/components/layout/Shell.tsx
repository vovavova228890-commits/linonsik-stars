import { Link, useLocation } from "wouter"
import { cn } from "@/lib/utils"
import { currentBotLabel } from "@/lib/bot-context"
import { LayoutDashboard, MessageSquareText, ShoppingCart, Sparkles, Users, Settings, Radio, Trophy, Store, Gift } from "lucide-react"

const navItems = [
  { href: "/", label: "Обзор", icon: LayoutDashboard },
  { href: "/orders", label: "Заказы", icon: ShoppingCart },
  { href: "/bonus-withdrawals", label: "Вывод бонусов", icon: Gift },
  { href: "/users", label: "Клиенты", icon: Users },
  { href: "/leaderboard", label: "Лидерборд", icon: Trophy },
  { href: "/shop", label: "Mini App", icon: Store },
  { href: "/reviews", label: "Отзывы", icon: MessageSquareText },
  { href: "/broadcast", label: "Рассылка", icon: Radio },
  { href: "/settings", label: "Настройки", icon: Settings },
]

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation()

  return (
    <div className="flex min-h-[100dvh] w-full flex-col md:flex-row bg-background text-foreground stellar-bg overflow-x-hidden">
      <div className="ambient-orb ambient-orb-gold" aria-hidden="true" />
      <div className="ambient-orb ambient-orb-violet" aria-hidden="true" />
      {/* Sidebar for Desktop */}
      <aside className="hidden md:flex w-[280px] shrink-0 flex-col border-r border-white/[0.06] bg-card/20 backdrop-blur-xl relative z-20">
        <div className="flex h-20 items-center px-8 border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-[0_0_15px_rgba(252,211,77,0.15)]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="flex flex-col">
              <span className="font-sans font-bold tracking-tight text-xl leading-none text-white">Звезды</span>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="text-[10px] font-mono font-medium uppercase tracking-[0.2em] text-muted-foreground">Console</span>
                <span className="h-1 w-1 rounded-full bg-primary/50" />
                <span className="text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-primary">{currentBotLabel()}</span>
              </div>
            </div>
          </div>
        </div>
        
        <nav className="flex-1 overflow-y-auto py-6 px-4 space-y-1">
          {navItems.map((item) => {
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href))
            return (
              <Link 
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-all duration-200 group relative",
                  isActive 
                    ? "text-primary bg-primary/10" 
                    : "text-muted-foreground hover:text-white hover:bg-white/5"
                )}
              >
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-1/2 bg-primary rounded-r-full shadow-[0_0_10px_rgba(252,211,77,0.5)]" />
                )}
                <item.icon className={cn("h-4 w-4 relative z-10", isActive ? "stroke-[2.5]" : "stroke-2")} />
                <span className="relative z-10 tracking-wide">{item.label}</span>
              </Link>
            )
          })}
        </nav>
        
        <div className="p-6">
          <div className="flex items-center gap-3 rounded-xl bg-black/40 p-4 border border-white/[0.06]">
            <div className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-success"></span>
            </div>
            <div className="text-xs font-mono font-medium text-muted-foreground uppercase tracking-widest">System Online</div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 relative pb-24 md:pb-0 z-10">
        <header className="glass-header flex h-16 items-center px-4 md:hidden sticky top-0">
          <div className="flex items-center gap-3">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary border border-primary/20">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="leading-none flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-white">Звезды</span>
              <span className="px-1.5 py-0.5 rounded bg-primary/10 text-[9px] font-mono font-bold text-primary uppercase border border-primary/20">{currentBotLabel()}</span>
            </div>
          </div>
        </header>
        
        <div className="flex-1 overflow-y-auto p-3 min-[380px]:p-4 sm:p-6 lg:p-8 xl:p-10 z-10">
          <div className="mx-auto max-w-[1440px] w-full animate-slide-up">
            {children}
          </div>
        </div>
      </main>

      {/* Bottom Navigation for Mobile */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 flex items-center overflow-x-auto glass-header pb-safe border-t border-white/[0.06] mobile-nav">
        {navItems.map((item) => {
          const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href))
          return (
            <Link 
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center min-w-[64px] flex-1 py-2.5 px-1 gap-1 transition-all duration-200 relative",
                isActive ? "text-primary" : "text-muted-foreground hover:text-white"
              )}
            >
              {isActive && (
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] bg-primary shadow-[0_0_10px_rgba(252,211,77,0.8)] rounded-b-full" />
              )}
              <item.icon className={cn("h-5 w-5", isActive ? "stroke-[2.5]" : "stroke-[1.5]")} />
              <span className="text-[9px] min-[380px]:text-[10px] font-medium tracking-tight min-[380px]:tracking-wider whitespace-nowrap">
                {item.label}
              </span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
