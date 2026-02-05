import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NFTCard } from './NFTCard';
import type { NFTCollection } from '@/types/nft';

interface CollectionGroupProps {
  collection: NFTCollection;
  selectedTokens: Set<string>;
  onToggleToken: (key: string) => void;
  onSelectAll: (contractAddress: string) => void;
  onDeselectAll: (contractAddress: string) => void;
  disabled?: boolean;
}

function makeKey(contractAddress: string, tokenId: string) {
  return `${contractAddress}:${tokenId}`;
}

export function CollectionGroup({
  collection,
  selectedTokens,
  onToggleToken,
  onSelectAll,
  onDeselectAll,
  disabled,
}: CollectionGroupProps) {
  const [expanded, setExpanded] = useState(true);

  const selectedCount = collection.items.filter(item =>
    selectedTokens.has(makeKey(item.contractAddress, item.tokenId))
  ).length;
  const allSelected = selectedCount === collection.items.length && collection.items.length > 0;

  return (
    <div className="mb-6" data-testid={`collection-group-${collection.contractAddress}`}>
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-2 min-w-0"
          data-testid={`button-toggle-collection-${collection.contractAddress}`}
        >
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <h3 className="text-sm font-bold truncate">
            {collection.name || 'Unknown Collection'}
          </h3>
          <Badge variant="secondary" className="text-[11px] shrink-0">
            {collection.items.length}
          </Badge>
          {selectedCount > 0 && (
            <Badge variant="default" className="text-[11px] shrink-0">
              {selectedCount} selected
            </Badge>
          )}
        </button>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => allSelected ? onDeselectAll(collection.contractAddress) : onSelectAll(collection.contractAddress)}
            disabled={disabled}
            data-testid={`button-select-all-${collection.contractAddress}`}
          >
            {allSelected ? 'Deselect All' : 'Select All'}
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {collection.items.map(item => (
            <NFTCard
              key={makeKey(item.contractAddress, item.tokenId)}
              nft={item}
              isSelected={selectedTokens.has(makeKey(item.contractAddress, item.tokenId))}
              onToggle={() => onToggleToken(makeKey(item.contractAddress, item.tokenId))}
              disabled={disabled}
            />
          ))}
        </div>
      )}
    </div>
  );
}
