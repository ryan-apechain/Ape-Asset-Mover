import '@rainbow-me/rainbowkit/styles.css';
import { useState, useEffect, useRef } from 'react';
import { Switch, Route } from 'wouter';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { WagmiProvider } from 'wagmi';
import { RainbowKitProvider, darkTheme, lightTheme } from '@rainbow-me/rainbowkit';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Header } from '@/components/Header';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ChainGuard } from '@/components/ChainGuard';
import { useTheme } from '@/hooks/use-theme';
import { createWagmiConfig } from '@/lib/wagmiConfig';
import Home from '@/pages/Home';
import NotFound from '@/pages/not-found';
import type { Config } from 'wagmi';
import { Loader2 } from 'lucide-react';

const wagmiQueryClient = new QueryClient();

let cachedConfig: Config | null = null;
let configPromise: Promise<Config> | null = null;

function getConfig(): Promise<Config> {
  if (cachedConfig) return Promise.resolve(cachedConfig);
  if (configPromise) return configPromise;

  configPromise = fetch('/api/config')
    .then(res => res.json())
    .then(data => {
      cachedConfig = createWagmiConfig(data.walletConnectProjectId || 'default');
      return cachedConfig;
    })
    .catch(() => {
      cachedConfig = createWagmiConfig('default');
      return cachedConfig;
    });

  return configPromise;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppContent() {
  const { theme } = useTheme();

  const rkTheme = theme === 'dark'
    ? darkTheme({
        accentColor: '#0025E0',
        accentColorForeground: 'white',
        borderRadius: 'medium',
        fontStack: 'system',
      })
    : lightTheme({
        accentColor: '#0025E0',
        accentColorForeground: 'white',
        borderRadius: 'medium',
        fontStack: 'system',
      });

  return (
    <RainbowKitProvider theme={rkTheme} initialChain={33139}>
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1">
          <ChainGuard>
            <Router />
          </ChainGuard>
        </main>
        <footer className="border-t border-border/50 py-4 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <p className="text-xs text-muted-foreground">
              Built on ApeChain
            </p>
            <div className="flex items-center gap-2">
              <a
                href="https://apescan.io"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted-foreground"
                data-testid="link-apescan"
                style={{ textDecoration: 'underline', textUnderlineOffset: '2px' }}
              >
                ApeScan
              </a>
              <ThemeToggle />
            </div>
          </div>
        </footer>
      </div>
      <Toaster />
    </RainbowKitProvider>
  );
}

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="w-12 h-12 rounded-md bg-primary flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-primary-foreground animate-spin" />
        </div>
        <p className="text-sm text-muted-foreground">Loading ApeChain NFT Transfer...</p>
      </div>
    </div>
  );
}

function App() {
  const [config, setConfig] = useState<Config | null>(cachedConfig);
  const initialized = useRef(false);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    if (cachedConfig) {
      setConfig(cachedConfig);
      return;
    }

    getConfig().then(c => setConfig(c));
  }, []);

  if (!config) {
    return <LoadingScreen />;
  }

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={wagmiQueryClient}>
        <TooltipProvider>
          <AppContent />
        </TooltipProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export default App;
