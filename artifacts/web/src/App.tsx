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

const routeLoaders = {
  login: () => import('@/pages/login'),
  dashboard: () => import('@/pages/dashboard'),
  automation: () => import('@/pages/automation'),
  settings: () => import('@/pages/settings'),
  module: () => import('@/pages/module'),
  topics: () => import('@/pages/topics'),
  studio: () => import('@/pages/studio'),
  approvals: () => import('@/pages/approvals'),
  publishing: () => import('@/pages/publishing'),
  analytics: () => import('@/pages/analytics'),
  privacy: () => import('@/pages/privacy'),
  terms: () => import('@/pages/terms'),
  notFound: () => import('@/pages/not-found'),
};

export function preloadRoute(path: string): void {
  const clean = path.split('?')[0] || '/';
  const map: Record<string, () => Promise<unknown>> = {
    '/': routeLoaders.dashboard,
    '/login': routeLoaders.login,
    '/automation': routeLoaders.automation,
    '/settings': routeLoaders.settings,
    '/topics': routeLoaders.topics,
    '/studio': routeLoaders.studio,
    '/modules/content-studio': routeLoaders.studio,
    '/approvals': routeLoaders.approvals,
    '/modules/approval-center': routeLoaders.approvals,
    '/publishing': routeLoaders.publishing,
    '/modules/publishing': routeLoaders.publishing,
    '/analytics': routeLoaders.analytics,
    '/modules/analytics': routeLoaders.analytics,
    '/privacy': routeLoaders.privacy,
    '/terms': routeLoaders.terms,
  };
  const loader = map[clean];
  if (loader) void loader();
}

const NotFound = lazy(routeLoaders.notFound);
const LoginPage = lazy(routeLoaders.login);
const Dashboard = lazy(routeLoaders.dashboard);
const AutomationPage = lazy(routeLoaders.automation);
const SettingsPage = lazy(routeLoaders.settings);
const ModulePage = lazy(routeLoaders.module);
const TopicsPage = lazy(routeLoaders.topics);
const StudioPage = lazy(routeLoaders.studio);
const ApprovalsPage = lazy(routeLoaders.approvals);
const PublishingPage = lazy(routeLoaders.publishing);
const AnalyticsPage = lazy(routeLoaders.analytics);
const PrivacyPage = lazy(routeLoaders.privacy);
const TermsPage = lazy(routeLoaders.terms);

if (typeof window !== 'undefined') {
  preloadRoute(window.location.pathname);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      staleTime: 120_000,
      gcTime: 600_000,
      retry: 1,
    },
  },
});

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
