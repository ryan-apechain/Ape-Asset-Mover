import { useState, useMemo } from 'react';
import { Loader2, AlertCircle, CheckCircle2, ArrowRight, Zap, ShieldOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { isAddress } from 'viem';
import { usePublicClient, useAccount, useChainId, useWalletClient } from 'wagmi';
import { erc721Abi } from '@/lib/erc721Abi';
import {
  BATCH_TRANSFER_ABI,
  BATCH_TRANSFER_BYTECODE,
  getSavedContractAddress,
  saveContractAddress,
} from '@/lib/batchTransferContract';
import type { NFTItem } from '@/types/nft';
import { useToast } from '@/hooks/use-toast';

interface TransferPanelProps {
  selectedNFTs: NFTItem[];
  ownerAddress: string;
  onTransferComplete: () => void;
  onClearSelection: () => void;
}

type TransferStep =
  | { type: 'idle' }
  | { type: 'deploying' }
  | { type: 'approving'; collection: string; current: number; total: number }
  | { type: 'transferring'; label: string; current: number; total: number }
  | { type: 'revoking'; collection: string; current: number; total: number }
  | { type: 'done'; success: number; failed: number };

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function TransferPanel({ selectedNFTs, ownerAddress, onTransferComplete, onClearSelection }: TransferPanelProps) {
  const [recipientAddress, setRecipientAddress] = useState('');
  const [step, setStep] = useState<TransferStep>({ type: 'idle' });
  const [txHashes, setTxHashes] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [approvedCollections, setApprovedCollections] = useState<string[]>([]);
  const [batchContractUsed, setBatchContractUsed] = useState<string | null>(null);
  const [showRevokeOption, setShowRevokeOption] = useState(false);
  const { toast } = useToast();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const { address } = useAccount();
  const chainId = useChainId();

  const isValidAddress = recipientAddress && isAddress(recipientAddress);
  const isSameAddress = isValidAddress && recipientAddress.toLowerCase() === ownerAddress.toLowerCase();
  const isWorking = step.type !== 'idle' && step.type !== 'done';

  const collectionGroups = useMemo(() => {
    const map = new Map<string, NFTItem[]>();
    for (const nft of selectedNFTs) {
      const group = map.get(nft.contractAddress) || [];
      group.push(nft);
      map.set(nft.contractAddress, group);
    }
    return map;
  }, [selectedNFTs]);

  const uniqueCollections = collectionGroups.size;

  const handleRevokeApprovals = async () => {
    if (!publicClient || !walletClient || !batchContractUsed || approvedCollections.length === 0) return;

    for (let i = 0; i < approvedCollections.length; i++) {
      const collectionAddr = approvedCollections[i];
      const collName = selectedNFTs.find(n => n.contractAddress === collectionAddr)?.collectionName || collectionAddr.slice(0, 10);
      setStep({
        type: 'revoking',
        collection: collName,
        current: i + 1,
        total: approvedCollections.length,
      });

      try {
        const revokeHash = await walletClient.writeContract({
          address: collectionAddr as `0x${string}`,
          abi: erc721Abi,
          functionName: 'setApprovalForAll',
          args: [batchContractUsed as `0x${string}`, false],
          chain: walletClient.chain,
          account: walletClient.account,
        });

        await publicClient.waitForTransactionReceipt({
          hash: revokeHash,
          confirmations: 1,
          timeout: 60_000,
        });

        await delay(500);
      } catch {
      }
    }

    setApprovedCollections([]);
    setBatchContractUsed(null);
    setShowRevokeOption(false);
    setStep({ type: 'idle' });
    toast({ title: 'Approvals Revoked', description: 'Collection approvals have been removed.' });
  };

  const handleBatchTransfer = async () => {
    if (!isValidAddress || isSameAddress || selectedNFTs.length === 0 || !publicClient || !walletClient || !address) return;
    if (chainId !== 33139) {
      setErrorMessage('Please switch to ApeChain network before transferring.');
      return;
    }

    setErrorMessage(null);
    setTxHashes([]);
    setApprovedCollections([]);
    setBatchContractUsed(null);
    setShowRevokeOption(false);

    try {
      let batchContractAddress = getSavedContractAddress(chainId);

      if (!batchContractAddress) {
        setStep({ type: 'deploying' });

        const deployHash = await walletClient.deployContract({
          abi: BATCH_TRANSFER_ABI,
          bytecode: BATCH_TRANSFER_BYTECODE,
          chain: walletClient.chain,
          account: walletClient.account,
        });

        const receipt = await publicClient.waitForTransactionReceipt({
          hash: deployHash,
          confirmations: 1,
          timeout: 120_000,
        });

        if (!receipt.contractAddress) {
          throw new Error('Failed to deploy batch transfer contract');
        }

        batchContractAddress = receipt.contractAddress;
        saveContractAddress(batchContractAddress, chainId);

        await delay(1500);
      }

      const contractAddr = batchContractAddress as `0x${string}`;
      setBatchContractUsed(batchContractAddress);
      const collectionEntries = Array.from(collectionGroups.entries());
      const newlyApproved: string[] = [];

      for (let i = 0; i < collectionEntries.length; i++) {
        const [collectionAddr] = collectionEntries[i];
        const collName = selectedNFTs.find(n => n.contractAddress === collectionAddr)?.collectionName || collectionAddr.slice(0, 10);

        setStep({
          type: 'approving',
          collection: collName,
          current: i + 1,
          total: collectionEntries.length,
        });

        const isApproved = await publicClient.readContract({
          address: collectionAddr as `0x${string}`,
          abi: erc721Abi,
          functionName: 'isApprovedForAll',
          args: [address, contractAddr],
        });

        if (!isApproved) {
          const approvalHash = await walletClient.writeContract({
            address: collectionAddr as `0x${string}`,
            abi: erc721Abi,
            functionName: 'setApprovalForAll',
            args: [contractAddr, true],
            chain: walletClient.chain,
            account: walletClient.account,
          });

          await publicClient.waitForTransactionReceipt({
            hash: approvalHash,
            confirmations: 1,
            timeout: 120_000,
          });

          setTxHashes(prev => [...prev, approvalHash]);
          newlyApproved.push(collectionAddr);

          await delay(1000);
        }
      }

      setApprovedCollections(newlyApproved);

      setStep({
        type: 'transferring',
        label: `${selectedNFTs.length} NFTs`,
        current: 1,
        total: 1,
      });

      const nftContracts = selectedNFTs.map(n => n.contractAddress as `0x${string}`);
      const tokenIds = selectedNFTs.map(n => BigInt(n.tokenId));

      const transferHash = await walletClient.writeContract({
        address: contractAddr,
        abi: BATCH_TRANSFER_ABI,
        functionName: 'batchTransfer',
        args: [nftContracts, tokenIds, recipientAddress as `0x${string}`],
        chain: walletClient.chain,
        account: walletClient.account,
      });

      await publicClient.waitForTransactionReceipt({
        hash: transferHash,
        confirmations: 1,
        timeout: 120_000,
      });

      setTxHashes(prev => [...prev, transferHash]);
      setStep({ type: 'done', success: selectedNFTs.length, failed: 0 });
      setShowRevokeOption(newlyApproved.length > 0);

      toast({
        title: 'Batch Transfer Complete',
        description: `Successfully transferred ${selectedNFTs.length} NFTs in a single transaction.`,
      });

      onTransferComplete();
    } catch (err: any) {
      const msg = err?.shortMessage || err?.message || 'Transfer failed';
      const isRejected = msg.includes('User rejected') || msg.includes('user rejected') || msg.includes('denied');

      setErrorMessage(isRejected ? 'Transaction rejected by user' : msg);
      setStep({ type: 'idle' });

      if (!isRejected) {
        toast({
          title: 'Transfer Failed',
          description: msg.length > 100 ? msg.slice(0, 100) + '...' : msg,
          variant: 'destructive',
        });
      }
    }
  };

  const handleFallbackTransfer = async () => {
    if (!isValidAddress || isSameAddress || selectedNFTs.length === 0 || !publicClient || !walletClient) return;
    if (chainId !== 33139) {
      setErrorMessage('Please switch to ApeChain network before transferring.');
      return;
    }

    setErrorMessage(null);
    setTxHashes([]);

    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < selectedNFTs.length; i++) {
      const nft = selectedNFTs[i];
      setStep({
        type: 'transferring',
        label: nft.name || `#${nft.tokenId}`,
        current: i + 1,
        total: selectedNFTs.length,
      });

      try {
        const hash = await walletClient.writeContract({
          address: nft.contractAddress as `0x${string}`,
          abi: erc721Abi,
          functionName: 'safeTransferFrom',
          args: [
            ownerAddress as `0x${string}`,
            recipientAddress as `0x${string}`,
            BigInt(nft.tokenId),
          ],
          chain: walletClient.chain,
          account: walletClient.account,
        });

        try {
          await publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 60_000 });
        } catch {}

        setTxHashes(prev => [...prev, hash]);
        successCount++;

        await delay(500);
      } catch (err: any) {
        const msg = err?.shortMessage || err?.message || '';
        if (msg.includes('User rejected') || msg.includes('user rejected') || msg.includes('denied')) {
          setErrorMessage('Transaction rejected by user');
          setStep({ type: 'done', success: successCount, failed: failCount });
          return;
        }
        failCount++;
      }
    }

    setStep({ type: 'done', success: successCount, failed: failCount });
    toast({
      title: 'Transfer Complete',
      description: `${successCount} succeeded, ${failCount} failed out of ${selectedNFTs.length} NFTs.`,
    });

    if (successCount > 0) onTransferComplete();
  };

  const stepLabel = (() => {
    switch (step.type) {
      case 'deploying':
        return 'Deploying batch contract (one-time setup)...';
      case 'approving':
        return `Approving ${step.collection} (${step.current}/${step.total})...`;
      case 'transferring':
        return `Transferring ${step.label} (${step.current}/${step.total})...`;
      case 'revoking':
        return `Revoking approval for ${step.collection} (${step.current}/${step.total})...`;
      case 'done':
        return `Done: ${step.success} transferred${step.failed > 0 ? `, ${step.failed} failed` : ''}`;
      default:
        return null;
    }
  })();

  const progressPercent = (() => {
    const approvalSteps = uniqueCollections;
    const totalSteps = approvalSteps + 2;
    switch (step.type) {
      case 'deploying':
        return (0.5 / totalSteps) * 100;
      case 'approving':
        return ((step.current) / totalSteps) * 100;
      case 'transferring':
        return ((approvalSteps + step.current) / totalSteps) * 100;
      case 'revoking':
        return (step.current / step.total) * 100;
      case 'done':
        return 100;
      default:
        return 0;
    }
  })();

  const estimatedSignatures = uniqueCollections + 1;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h3 className="text-sm font-bold">Transfer Details</h3>
          <Badge variant="secondary" className="text-[11px]">
            {selectedNFTs.length} NFT{selectedNFTs.length !== 1 ? 's' : ''} selected
          </Badge>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
              Recipient Address
            </label>
            <Input
              placeholder="0x..."
              value={recipientAddress}
              onChange={e => setRecipientAddress(e.target.value)}
              disabled={isWorking}
              className="font-mono text-sm"
              data-testid="input-recipient-address"
            />
            {recipientAddress && !isValidAddress && (
              <p className="text-xs text-destructive mt-1.5 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Invalid address format
              </p>
            )}
            {isSameAddress && (
              <p className="text-xs text-destructive mt-1.5 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Cannot send to your own address
              </p>
            )}
          </div>

          {isValidAddress && !isSameAddress && selectedNFTs.length > 1 && step.type === 'idle' && (
            <div className="bg-muted/50 rounded-md p-2.5">
              <div className="flex items-start gap-2">
                <Zap className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                <div className="text-[11px] text-muted-foreground leading-relaxed">
                  <span className="font-medium text-foreground">Batch mode:</span>{' '}
                  {selectedNFTs.length} NFTs across {uniqueCollections} collection{uniqueCollections !== 1 ? 's' : ''}.
                  {' '}~{estimatedSignatures} signature{estimatedSignatures !== 1 ? 's' : ''} instead of {selectedNFTs.length}.
                </div>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="bg-destructive/10 rounded-md p-2.5 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-destructive mt-0.5 shrink-0" />
              <p className="text-[11px] text-destructive leading-relaxed">{errorMessage}</p>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              onClick={handleBatchTransfer}
              disabled={!isValidAddress || isSameAddress || selectedNFTs.length === 0 || isWorking || !walletClient}
              className="flex-1 min-w-[140px]"
              data-testid="button-send-nfts"
            >
              {isWorking ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {step.type === 'deploying'
                    ? 'Deploying...'
                    : step.type === 'approving'
                    ? `Approving ${step.current}/${step.total}`
                    : step.type === 'revoking'
                    ? `Revoking ${step.current}/${step.total}`
                    : 'Sending...'}
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4 mr-2" />
                  Batch Send {selectedNFTs.length} NFT{selectedNFTs.length !== 1 ? 's' : ''}
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={onClearSelection}
              disabled={isWorking}
              data-testid="button-clear-selection"
            >
              Clear
            </Button>
          </div>

          {step.type === 'idle' && selectedNFTs.length >= 1 && (
            <button
              onClick={handleFallbackTransfer}
              disabled={!isValidAddress || isSameAddress || selectedNFTs.length === 0 || !walletClient}
              className="text-[11px] text-muted-foreground underline-offset-2 underline opacity-70 disabled:opacity-30 disabled:cursor-not-allowed"
              data-testid="button-individual-transfer"
            >
              Or send individually ({selectedNFTs.length} signature{selectedNFTs.length !== 1 ? 's' : ''})
            </button>
          )}
        </div>
      </Card>

      {(isWorking || step.type === 'done') && (
        <Card className="p-4">
          <h3 className="text-sm font-bold mb-3">Transfer Progress</h3>

          <div className="mb-3">
            <Progress value={progressPercent} className="h-1.5" />
            <p className="text-[11px] text-muted-foreground mt-1.5">
              {stepLabel}
            </p>
          </div>

          {txHashes.length > 0 && (
            <div className="space-y-1.5">
              {txHashes.map((hash, idx) => (
                <div
                  key={hash}
                  className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-md bg-muted/50 text-sm"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="text-xs font-mono truncate text-muted-foreground">
                      {hash.slice(0, 10)}...{hash.slice(-6)}
                    </span>
                  </div>
                  <a
                    href={`https://apescan.io/tx/${hash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-primary font-medium shrink-0"
                    data-testid={`link-tx-${idx}`}
                  >
                    View
                    <ArrowRight className="w-2.5 h-2.5 inline ml-0.5" />
                  </a>
                </div>
              ))}
            </div>
          )}

          {showRevokeOption && step.type === 'done' && (
            <div className="mt-3 pt-3 border-t">
              <div className="flex items-start gap-2 mb-2">
                <ShieldOff className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  For extra safety, you can revoke the batch contract's approval for your collections.
                  This prevents any future use without re-approving.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRevokeApprovals}
                data-testid="button-revoke-approvals"
              >
                <ShieldOff className="w-3.5 h-3.5 mr-1.5" />
                Revoke Approvals ({approvedCollections.length})
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
