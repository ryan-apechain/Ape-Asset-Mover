import { Check, Coins } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import type { TokenItem } from '@/types/nft';

interface TokenCardProps {
  token: TokenItem;
  isSelected: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

export function TokenCard({ token, isSelected, onToggle, disabled }: TokenCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      className={`
        relative w-full rounded-md overflow-visible text-left transition-all duration-150
        ${isSelected ? 'ring-2 ring-primary/30' : ''}
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover-elevate active-elevate-2'}
      `}
      data-testid={`card-token-${token.contractAddress}`}
    >
      <div className="rounded-md overflow-hidden bg-card border border-card-border p-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0 overflow-hidden">
          {token.logoUrl && !imgError ? (
            <img
              src={token.logoUrl}
              alt={token.symbol}
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <Coins className="w-5 h-5 text-muted-foreground/60" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-semibold truncate" data-testid={`text-token-symbol-${token.contractAddress}`}>
              {token.symbol}
            </p>
            {token.isNative && (
              <Badge variant="secondary" className="text-[9px] py-0 px-1">Native</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            {token.name}
          </p>
        </div>

        <div className="text-right shrink-0">
          <p className="text-sm font-medium tabular-nums" data-testid={`text-token-balance-${token.contractAddress}`}>
            {formatBalance(token.formattedBalance)}
          </p>
        </div>

        {isSelected && (
          <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5 text-primary-foreground" strokeWidth={3} />
          </div>
        )}
      </div>
    </button>
  );
}

function formatBalance(balance: string): string {
  const num = parseFloat(balance);
  if (isNaN(num)) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(2)}K`;
  if (num >= 1) return num.toFixed(4).replace(/\.?0+$/, '');
  if (num > 0) return num.toPrecision(4);
  return '0';
}
