import { Check, ImageOff } from 'lucide-react';
import { useState } from 'react';
import type { NFTItem } from '@/types/nft';

interface NFTCardProps {
  nft: NFTItem;
  isSelected: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

export function NFTCard({ nft, isSelected, onToggle, disabled }: NFTCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      className={`
        relative group rounded-md overflow-visible text-left transition-all duration-150
        ${isSelected ? 'nft-card-selected ring-2 ring-primary/30' : ''}
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover-elevate active-elevate-2'}
      `}
      data-testid={`card-nft-${nft.contractAddress}-${nft.tokenId}`}
    >
      <div className="rounded-md overflow-hidden bg-card border border-card-border">
        <div className="aspect-square relative bg-muted">
          {nft.imageUrl && !imgError ? (
            <img
              src={nft.imageUrl}
              alt={nft.name || `#${nft.tokenId}`}
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <ImageOff className="w-8 h-8 text-muted-foreground/40" />
            </div>
          )}

          {isSelected && (
            <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-primary flex items-center justify-center">
              <Check className="w-3.5 h-3.5 text-primary-foreground" strokeWidth={3} />
            </div>
          )}
        </div>

        <div className="p-2.5">
          <p className="text-xs font-medium text-muted-foreground truncate leading-tight">
            {nft.collectionName || 'Unknown Collection'}
          </p>
          <p className="text-sm font-semibold truncate leading-snug mt-0.5" data-testid={`text-nft-name-${nft.tokenId}`}>
            {nft.name || `#${nft.tokenId}`}
          </p>
        </div>
      </div>
    </button>
  );
}
