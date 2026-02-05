import { useAccount, useSwitchChain } from 'wagmi';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AlertCircle, Loader2 } from 'lucide-react';
import { apechain } from '@/lib/wagmiConfig';

interface ChainGuardProps {
  children: React.ReactNode;
}

export function ChainGuard({ children }: ChainGuardProps) {
  const { chain, isConnected } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (!isConnected) {
    return <>{children}</>;
  }

  if (chain?.id !== apechain.id) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <Card className="p-6 max-w-md mx-auto text-center">
          <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6 text-destructive" />
          </div>
          <h3 className="text-lg font-bold mb-2">Wrong Network</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Please switch to ApeChain to use this tool. You are currently connected to {chain?.name || 'an unsupported network'}.
          </p>
          <Button
            onClick={() => switchChain({ chainId: apechain.id })}
            disabled={isPending}
            data-testid="button-switch-chain"
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Switching...
              </>
            ) : (
              'Switch to ApeChain'
            )}
          </Button>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
