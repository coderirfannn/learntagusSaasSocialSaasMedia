import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { ThemeProvider } from 'next-themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { useGetCurrentSession, getGetCurrentSessionQueryKey } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppShell, Wordmark } from '@/components/app-shell';
import { Bone, ErrorBlock } from '@/components/kit';
import { apiErrorMessage, apiErrorStatus } from '@/lib/format';

const NotFound = lazy(() => import('@/pages/not-found'));
const LoginPage = lazy(() => import('@/pages/login'));
const Dashboard = lazy(() => import('@/pages/dashboard'));
const AutomationPage = lazy(() => import('@/pages/automation'));
const SettingsPage = lazy(() => import('@/pages/settings'));
const ModulePage = lazy(() => import('@/pages/module'));
const TopicsPage = lazy(() => import('@/pages/topics'));
const StudioPage = lazy(() => import('@/pages/studio'));
const ApprovalsPage = lazy(() => import('@/pages/approvals'));
const PublishingPage = lazy(() => import('@/pages/publishing'));
const AnalyticsPage = lazy(() => import('@/pages/analytics'));
const PrivacyPage = lazy(() => import('@/pages/privacy'));
const TermsPage = lazy(() => import('@/pages/terms'));

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 30000 } } });

const PROTECTED = [/^\/$/, /^\/automation$/, /^\/settings$/, /^\/topics$/, /^\/studio$/, /^\/approvals$/, /^\/publishing$/, /^\/analytics$/, /^\/modules\/[^/]+$/];

function Splash() {
  return (
    <div className="min-h-[100dvh] grid place-items-center bg-background">
      <div className="flex flex-col items-center gap-4"><Wordmark /><Bone className="h-1 w-32" /></div>
    </div>
  );
}

function AuthGate({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const session = useGetCurrentSession({ query: { queryKey: getGetCurrentSessionQueryKey(), retry: false } });
  const isProtected = PROTECTED.some((r) => r.test(location));
  const unauth = session.isError && apiErrorStatus(session.error) === 401;
  const authed = !!session.data?.authenticated;

  useEffect(() => {
    if (isProtected && (unauth || (session.data && !session.data.authenticated))) setLocation('/login');
    if (location === '/login' && authed) setLocation('/');
  }, [isProtected, unauth, authed, location, session.data, setLocation]);

  if (location === '/login') return authed ? <Splash /> : <>{children}</>;
  if (!isProtected) return <>{children}</>;
  if (session.isLoading || unauth) return <Splash />;
  if (session.isError) {
    return (
      <div className="min-h-[100dvh] grid place-items-center px-6">
        <div className="w-full max-w-md space-y-5"><Wordmark /><ErrorBlock message={apiErrorMessage(session.error, 'Could not reach the server.')} onRetry={() => session.refetch()} /></div>
      </div>
    );
  }
  if (!session.data || !authed) return <Splash />;
  return <AppShell session={session.data}>{children}</AppShell>;
}

function Router() {
  return (
    <AuthGate>
      <RoutedErrorBoundary>
        <Suspense fallback={<div className="py-12 grid place-items-center"><Bone className="h-1.5 w-32" /></div>}>
          <Switch>
            <Route path="/login" component={LoginPage} />
            <Route path="/privacy" component={PrivacyPage} />
            <Route path="/terms" component={TermsPage} />
            <Route path="/" component={Dashboard} />
            <Route path="/automation" component={AutomationPage} />
            <Route path="/settings" component={SettingsPage} />
            <Route path="/topics" component={TopicsPage} />
            <Route path="/studio" component={StudioPage} />
            <Route path="/approvals" component={ApprovalsPage} />
            <Route path="/publishing" component={PublishingPage} />
            <Route path="/analytics" component={AnalyticsPage} />
            <Route path="/modules/analytics" component={AnalyticsPage} />
            <Route path="/modules/publishing" component={PublishingPage} />
            <Route path="/modules/approval-center" component={ApprovalsPage} />
            <Route path="/modules/content-studio" component={StudioPage} />
            <Route path="/modules/:moduleKey" component={ModulePage} />
            <Route component={NotFound} />
          </Switch>
        </Suspense>
      </RoutedErrorBoundary>
    </AuthGate>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="lt-theme">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
