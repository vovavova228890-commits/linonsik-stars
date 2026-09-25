import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import { Toaster } from 'sonner';

import { Shell } from '@/components/layout/Shell';
import Dashboard from '@/pages/Dashboard';
import Orders from '@/pages/Orders';
import Users from '@/pages/Users';
import Settings from '@/pages/Settings';
import Broadcast from '@/pages/Broadcast';
import Reviews from '@/pages/Reviews';
import NotFound from '@/pages/not-found';
import UserShop from '@/pages/UserShop';
import Leaderboard from '@/pages/Leaderboard';
import BonusWithdrawals from '@/pages/BonusWithdrawals';

const queryClient = new QueryClient();

function Router() {
  if (window.location.pathname.endsWith("/shop") || window.location.pathname.endsWith("/shop/")) {
    return <UserShop />;
  }
  return (
    <Shell>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/orders" component={Orders} />
        <Route path="/bonus-withdrawals" component={BonusWithdrawals} />
        <Route path="/users" component={Users} />
        <Route path="/leaderboard" component={Leaderboard} />
        <Route path="/settings" component={Settings} />
        <Route path="/broadcast" component={Broadcast} />
        <Route path="/reviews" component={Reviews} />
        <Route component={NotFound} />
      </Switch>
    </Shell>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Router />
      </WouterRouter>
      <Toaster theme="dark" richColors />
    </QueryClientProvider>
  );
}

export default App;
