import { ConnectButton } from '@rainbow-me/rainbowkit';
import { Shield } from 'lucide-react';

export function Header() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/50" style={{ backdropFilter: 'blur(12px)', backgroundColor: 'hsla(var(--background) / 0.85)' }}>
      <div className="mx-auto flex items-center justify-between gap-4 px-4 py-3 max-w-7xl sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-9 h-9 rounded-md bg-primary">
            <Shield className="w-5 h-5 text-primary-foreground" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight leading-tight" data-testid="text-app-title">
              APECHAIN
            </span>
            <span className="text-[11px] font-medium text-muted-foreground leading-tight tracking-wide uppercase">
              Asset Transfer
            </span>
          </div>
        </div>
        <div data-testid="button-connect-wallet">
          <ConnectButton
            chainStatus="icon"
            showBalance={false}
            accountStatus={{
              smallScreen: 'avatar',
              largeScreen: 'full',
            }}
          />
        </div>
      </div>
    </header>
  );
}
