import { Wallet, PackageOpen, Unplug, Coins } from 'lucide-react';
import { ConnectButton } from '@rainbow-me/rainbowkit';

interface EmptyStateProps {
  type: 'not-connected' | 'no-nfts' | 'no-tokens' | 'loading-error';
  message?: string;
  onRetry?: () => void;
}

export function EmptyState({ type, message, onRetry }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
      <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-5">
        {type === 'not-connected' && <Wallet className="w-7 h-7 text-muted-foreground" />}
        {type === 'no-nfts' && <PackageOpen className="w-7 h-7 text-muted-foreground" />}
        {type === 'no-tokens' && <Coins className="w-7 h-7 text-muted-foreground" />}
        {type === 'loading-error' && <Unplug className="w-7 h-7 text-muted-foreground" />}
      </div>

      {type === 'not-connected' && (
        <>
          <h3 className="text-lg font-bold mb-2">Connect Your Wallet</h3>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm">
            Connect your ApeChain wallet to view your assets and start transferring them.
          </p>
          <div data-testid="button-connect-wallet-hero">
            <ConnectButton />
          </div>
        </>
      )}

      {type === 'no-nfts' && (
        <>
          <h3 className="text-lg font-bold mb-2">No NFTs Found</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            {message || 'No NFTs were found in this wallet on ApeChain. Make sure you are connected to the correct wallet.'}
          </p>
        </>
      )}

      {type === 'no-tokens' && (
        <>
          <h3 className="text-lg font-bold mb-2">No Tokens Found</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            {message || 'No ERC20 tokens were found in this wallet on ApeChain.'}
          </p>
        </>
      )}

      {type === 'loading-error' && (
        <>
          <h3 className="text-lg font-bold mb-2">Something Went Wrong</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-sm">
            {message || 'We could not load your assets. Please try again.'}
          </p>
        </>
      )}
    </div>
  );
}
