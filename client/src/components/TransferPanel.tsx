import { useState, useMemo, useCallback, useEffect } from 'react';
import { Loader2, AlertCircle, CheckCircle2, ArrowRight, Zap, ShieldOff, Plus, Trash2, Coins, Image, ChevronDown, ChevronUp, Shuffle, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { isAddress, getAddress, parseUnits, parseEther } from 'viem';
import { usePublicClient, useAccount, useChainId, useWalletClient } from 'wagmi';
import { erc721Abi } from '@/lib/erc721Abi';
import { erc20Abi } from '@/lib/erc20Abi';
import {
  BATCH_TRANSFER_ABI,
  BATCH_TRANSFER_BYTECODE,
  getSavedContractAddress,
  saveContractAddress,
} from '@/lib/batchTransferContract';
import type { NFTItem, TokenItem } from '@/types/nft';
import { useToast } from '@/hooks/use-toast';

interface TransferPanelProps {
  selectedNFTs: NFTItem[];
  selectedTokens: TokenItem[];
  ownerAddress: string;
  onTransferComplete: () => void;
  onClearSelection: () => void;
}

interface RecipientRow {
  id: string;
  address: string;
  tokenAmounts: Record<string, string>;
}

type TransferStep =
  | { type: 'idle' }
  | { type: 'deploying' }
  | { type: 'approving'; label: string; current: number; total: number }
  | { type: 'transferring'; label: string; current: number; total: number }
  | { type: 'revoking'; label: string; current: number; total: number }
  | { type: 'done'; success: number; failed: number };

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function makeKey(contractAddress: string, tokenId: string) {
  return `${contractAddress}:${tokenId}`;
}

let nextId = 1;
function genId() {
  return `r-${nextId++}`;
}

export function TransferPanel({ selectedNFTs, selectedTokens, ownerAddress, onTransferComplete, onClearSelection }: TransferPanelProps) {
  const [recipients, setRecipients] = useState<RecipientRow[]>([{ id: genId(), address: '', tokenAmounts: {} }]);
  const [nftAssignments, setNftAssignments] = useState<Record<string, string>>({});
  const [expandedRecipient, setExpandedRecipient] = useState<string | null>(null);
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

  const hasNFTs = selectedNFTs.length > 0;
  const hasTokens = selectedTokens.length > 0;
  const isMultiRecipient = recipients.length > 1;
  const isWorking = step.type !== 'idle' && step.type !== 'done';

  const validRecipients = useMemo(() => {
    return recipients.filter(r => r.address && isAddress(r.address) && r.address.toLowerCase() !== ownerAddress.toLowerCase());
  }, [recipients, ownerAddress]);

  const hasValidRecipient = validRecipients.length > 0;

  const splitNFTsEvenly = useCallback(() => {
    if (validRecipients.length === 0 || selectedNFTs.length === 0) return;
    const newAssignments: Record<string, string> = {};
    selectedNFTs.forEach((nft, idx) => {
      const recipientIdx = idx % validRecipients.length;
      newAssignments[makeKey(nft.contractAddress, nft.tokenId)] = validRecipients[recipientIdx].id;
    });
    setNftAssignments(newAssignments);
  }, [validRecipients, selectedNFTs]);

  useEffect(() => {
    if (validRecipients.length > 0 && hasNFTs) {
      setNftAssignments(prev => {
        const validIds = new Set(validRecipients.map(r => r.id));
        const nftKeys = new Set(selectedNFTs.map(n => makeKey(n.contractAddress, n.tokenId)));
        const cleaned: Record<string, string> = {};
        let needsReassign = false;

        for (const [key, recipientId] of Object.entries(prev)) {
          if (nftKeys.has(key) && validIds.has(recipientId)) {
            cleaned[key] = recipientId;
          }
        }

        for (const nft of selectedNFTs) {
          const key = makeKey(nft.contractAddress, nft.tokenId);
          if (!cleaned[key]) {
            needsReassign = true;
            break;
          }
        }

        if (needsReassign) {
          const unassigned = selectedNFTs.filter(n => !cleaned[makeKey(n.contractAddress, n.tokenId)]);
          let assignIdx = 0;
          for (const nft of unassigned) {
            cleaned[makeKey(nft.contractAddress, nft.tokenId)] = validRecipients[assignIdx % validRecipients.length].id;
            assignIdx++;
          }
        }

        return cleaned;
      });
    }
  }, [validRecipients, selectedNFTs, hasNFTs]);

  const nftsPerRecipient = useMemo(() => {
    const map: Record<string, NFTItem[]> = {};
    for (const r of recipients) {
      map[r.id] = [];
    }
    for (const nft of selectedNFTs) {
      const key = makeKey(nft.contractAddress, nft.tokenId);
      const recipientId = nftAssignments[key];
      if (recipientId && map[recipientId]) {
        map[recipientId].push(nft);
      }
    }
    return map;
  }, [nftAssignments, selectedNFTs, recipients]);

  const reassignNFT = useCallback((nftKey: string, toRecipientId: string) => {
    setNftAssignments(prev => ({ ...prev, [nftKey]: toRecipientId }));
  }, []);

  const hasValidRecipientCount = validRecipients.length;

  const addRecipient = useCallback(() => {
    setRecipients(prev => [...prev, { id: genId(), address: '', tokenAmounts: {} }]);
  }, []);

  const handleCSVImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) return;
      const addresses = text
        .split(/[\r\n,]+/)
        .map(s => s.trim())
        .filter(s => s.length > 0 && isAddress(s));

      if (addresses.length === 0) {
        toast({ title: 'No valid addresses found', description: 'CSV should contain wallet addresses (0x...), one per line or comma-separated.', variant: 'destructive' });
        return;
      }

      const seenLower = new Map<string, string>();
      for (const addr of addresses) {
        const lower = addr.toLowerCase();
        if (!seenLower.has(lower)) seenLower.set(lower, getAddress(addr));
      }
      const unique = [...seenLower.values()];
      const newRecipients: RecipientRow[] = unique.map(addr => ({
        id: genId(),
        address: addr,
        tokenAmounts: {},
      }));

      setRecipients(prev => {
        const hasEmpty = prev.length === 1 && !prev[0].address;
        return hasEmpty ? newRecipients : [...prev, ...newRecipients];
      });

      toast({ title: `${unique.length} address${unique.length !== 1 ? 'es' : ''} imported`, description: 'Recipients added from CSV file.' });
    };
    reader.readAsText(file);
    e.target.value = '';
  }, [toast]);

  const removeRecipient = useCallback((id: string) => {
    setRecipients(prev => prev.length > 1 ? prev.filter(r => r.id !== id) : prev);
  }, []);

  const updateRecipientAddress = useCallback((id: string, addr: string) => {
    setRecipients(prev => prev.map(r => r.id === id ? { ...r, address: addr } : r));
  }, []);

  const updateTokenAmount = useCallback((recipientId: string, tokenAddress: string, amount: string) => {
    setRecipients(prev =>
      prev.map(r =>
        r.id === recipientId
          ? { ...r, tokenAmounts: { ...r.tokenAmounts, [tokenAddress]: amount } }
          : r
      )
    );
  }, []);

  const nftCollectionGroups = useMemo(() => {
    const map = new Map<string, NFTItem[]>();
    for (const nft of selectedNFTs) {
      const group = map.get(nft.contractAddress) || [];
      group.push(nft);
      map.set(nft.contractAddress, group);
    }
    return map;
  }, [selectedNFTs]);

  const uniqueCollections = nftCollectionGroups.size;

  const tokenAmountErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    for (const token of selectedTokens) {
      let totalSend = 0;
      for (const r of validRecipients) {
        const amt = r.tokenAmounts[token.contractAddress];
        if (amt) totalSend += parseFloat(amt) || 0;
      }
      const balance = parseFloat(token.formattedBalance);
      if (totalSend > balance) {
        errors[token.contractAddress] = `Total exceeds balance (${token.formattedBalance} ${token.symbol})`;
      }
    }
    return errors;
  }, [selectedTokens, validRecipients]);

  const hasTokenAmountErrors = Object.keys(tokenAmountErrors).length > 0;

  const hasUnassignedNFTs = hasNFTs && isMultiRecipient && hasValidRecipient &&
    selectedNFTs.some(nft => !nftAssignments[makeKey(nft.contractAddress, nft.tokenId)]);

  const canSend = hasValidRecipient && (hasNFTs || hasTokens) && !isWorking && !hasTokenAmountErrors && !hasUnassignedNFTs && !!walletClient;

  const handleRevokeApprovals = async () => {
    if (!publicClient || !walletClient || !batchContractUsed || approvedCollections.length === 0) return;

    for (let i = 0; i < approvedCollections.length; i++) {
      const collectionAddr = approvedCollections[i];
      const collName = selectedNFTs.find(n => n.contractAddress === collectionAddr)?.collectionName || collectionAddr.slice(0, 10);
      setStep({ type: 'revoking', label: collName, current: i + 1, total: approvedCollections.length });

      try {
        const revokeHash = await walletClient.writeContract({
          address: collectionAddr as `0x${string}`,
          abi: erc721Abi,
          functionName: 'setApprovalForAll',
          args: [batchContractUsed as `0x${string}`, false],
          chain: walletClient.chain,
          account: walletClient.account,
        });
        await publicClient.waitForTransactionReceipt({ hash: revokeHash, confirmations: 1, timeout: 60_000 });
        await delay(500);
      } catch {}
    }

    setApprovedCollections([]);
    setBatchContractUsed(null);
    setShowRevokeOption(false);
    setStep({ type: 'idle' });
    toast({ title: 'Approvals Revoked', description: 'Collection approvals have been removed.' });
  };

  const handleTransfer = async () => {
    if (!canSend || !publicClient || !walletClient || !address) return;
    if (chainId !== 33139) {
      setErrorMessage('Please switch to ApeChain network before transferring.');
      return;
    }

    const senderAddress = address;

    setErrorMessage(null);
    setTxHashes([]);
    setApprovedCollections([]);
    setBatchContractUsed(null);
    setShowRevokeOption(false);

    let successCount = 0;
    let failCount = 0;

    const transferOps: { label: string; execute: () => Promise<string> }[] = [];

    if (hasTokens) {
      for (const recipient of validRecipients) {
        for (const token of selectedTokens) {
          const amountStr = recipient.tokenAmounts[token.contractAddress];
          if (!amountStr || parseFloat(amountStr) <= 0) continue;

          try {
            if (token.isNative) {
              const amount = parseEther(amountStr);
              transferOps.push({
                label: `${amountStr} ${token.symbol} to ${recipient.address.slice(0, 6)}...`,
                execute: async () => {
                  return await walletClient.sendTransaction({
                    to: recipient.address as `0x${string}`,
                    value: amount,
                    chain: walletClient.chain,
                    account: walletClient.account,
                  });
                },
              });
            } else {
              const amount = parseUnits(amountStr, token.decimals);
              transferOps.push({
                label: `${amountStr} ${token.symbol} to ${recipient.address.slice(0, 6)}...`,
                execute: async () => {
                  return await walletClient.writeContract({
                    address: token.contractAddress as `0x${string}`,
                    abi: erc20Abi,
                    functionName: 'transfer',
                    args: [recipient.address as `0x${string}`, amount],
                    chain: walletClient.chain,
                    account: walletClient.account,
                  });
                },
              });
            }
          } catch {}
        }
      }
    }

    if (hasNFTs) {
      const recipientNFTGroups: { recipientAddr: string; nfts: NFTItem[] }[] = [];
      for (const recipient of validRecipients) {
        const rawNFTs = isMultiRecipient
          ? (nftsPerRecipient[recipient.id] || [])
          : selectedNFTs;
        const recipientNFTs = rawNFTs.filter(nft => nft.contractAddress && isAddress(nft.contractAddress));
        if (recipientNFTs.length > 0) {
          recipientNFTGroups.push({ recipientAddr: recipient.address, nfts: recipientNFTs });
        }
      }

      const totalNFTs = recipientNFTGroups.reduce((sum, g) => sum + g.nfts.length, 0);
      const canBatch = totalNFTs > 1;

      if (canBatch) {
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
            const receipt = await publicClient.waitForTransactionReceipt({ hash: deployHash, confirmations: 1, timeout: 120_000 });
            if (!receipt.contractAddress) throw new Error('Failed to deploy batch transfer contract');
            batchContractAddress = receipt.contractAddress;
            saveContractAddress(batchContractAddress, chainId);
            await delay(1500);
          }

          const contractAddr = batchContractAddress as `0x${string}`;
          setBatchContractUsed(batchContractAddress);

          const collectionEntries = Array.from(nftCollectionGroups.entries());
          const newlyApproved: string[] = [];

          for (let i = 0; i < collectionEntries.length; i++) {
            const [collectionAddr] = collectionEntries[i];
            const collName = selectedNFTs.find(n => n.contractAddress === collectionAddr)?.collectionName || collectionAddr.slice(0, 10);
            setStep({ type: 'approving', label: collName, current: i + 1, total: collectionEntries.length });

            const isApproved = await publicClient.readContract({
              address: collectionAddr as `0x${string}`,
              abi: erc721Abi,
              functionName: 'isApprovedForAll',
              args: [senderAddress, contractAddr],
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
              await publicClient.waitForTransactionReceipt({ hash: approvalHash, confirmations: 1, timeout: 120_000 });
              setTxHashes(prev => [...prev, approvalHash]);
              newlyApproved.push(collectionAddr);
              await delay(1000);
            }
          }

          setApprovedCollections(newlyApproved);

          const allNftContracts: `0x${string}`[] = [];
          const allTokenIds: bigint[] = [];
          const allRecipientAddrs: `0x${string}`[] = [];

          for (const group of recipientNFTGroups) {
            for (const nft of group.nfts) {
              allNftContracts.push(nft.contractAddress as `0x${string}`);
              allTokenIds.push(BigInt(nft.tokenId));
              allRecipientAddrs.push(group.recipientAddr as `0x${string}`);
            }
          }

          const recipientCount = recipientNFTGroups.length;
          const nftCount = allNftContracts.length;
          setStep({
            type: 'transferring',
            label: `${nftCount} NFT${nftCount !== 1 ? 's' : ''} to ${recipientCount} wallet${recipientCount !== 1 ? 's' : ''}`,
            current: 1,
            total: 1 + transferOps.length,
          });

          const transferHash = await walletClient.writeContract({
            address: contractAddr,
            abi: BATCH_TRANSFER_ABI,
            functionName: 'batchTransferMulti',
            args: [allNftContracts, allTokenIds, allRecipientAddrs],
            chain: walletClient.chain,
            account: walletClient.account,
          });
          await publicClient.waitForTransactionReceipt({ hash: transferHash, confirmations: 1, timeout: 120_000 });
          setTxHashes(prev => [...prev, transferHash]);
          successCount += nftCount;

          setShowRevokeOption(newlyApproved.length > 0);
        } catch (err: any) {
          const msg = err?.shortMessage || err?.message || 'NFT batch transfer failed';
          if (msg.includes('User rejected') || msg.includes('user rejected') || msg.includes('denied')) {
            setErrorMessage('Transaction rejected by user');
            setStep({ type: 'idle' });
            return;
          }
          if (msg.includes('Proposal expired') || msg.includes('proposal expired') || msg.includes('session expired') || msg.includes('Session expired')) {
            setErrorMessage('Wallet signing request expired. Please try again.');
            setStep({ type: 'idle' });
            return;
          }
          failCount += selectedNFTs.length - successCount;
          setErrorMessage(msg);
        }
      } else if (totalNFTs === 1) {
        const group = recipientNFTGroups[0];
        const nft = group.nfts[0];
        transferOps.push({
          label: `${nft.name || '#' + nft.tokenId} to ${group.recipientAddr.slice(0, 6)}...`,
          execute: async () => {
            return await walletClient.writeContract({
              address: nft.contractAddress as `0x${string}`,
              abi: erc721Abi,
              functionName: 'safeTransferFrom',
              args: [ownerAddress as `0x${string}`, group.recipientAddr as `0x${string}`, BigInt(nft.tokenId)],
              chain: walletClient.chain,
              account: walletClient.account,
            });
          },
        });
      }
    }

    const totalOps = transferOps.length;
    for (let i = 0; i < totalOps; i++) {
      const op = transferOps[i];
      setStep({ type: 'transferring', label: op.label, current: i + 1, total: totalOps });

      try {
        const hash = await op.execute();
        try {
          await publicClient.waitForTransactionReceipt({ hash: hash as `0x${string}`, confirmations: 1, timeout: 60_000 });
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
        if (msg.includes('Proposal expired') || msg.includes('proposal expired') || msg.includes('session expired') || msg.includes('Session expired')) {
          setErrorMessage('Wallet signing request expired. Please try again.');
          setStep({ type: 'done', success: successCount, failed: failCount });
          return;
        }
        failCount++;
      }
    }

    setStep({ type: 'done', success: successCount, failed: failCount });
    toast({
      title: 'Transfer Complete',
      description: `${successCount} transfer${successCount !== 1 ? 's' : ''} succeeded${failCount > 0 ? `, ${failCount} failed` : ''}.`,
    });

    if (successCount > 0) onTransferComplete();
  };

  const stepLabel = (() => {
    switch (step.type) {
      case 'deploying': return 'Deploying batch contract (one-time setup)...';
      case 'approving': return `Approving ${step.label} (${step.current}/${step.total})...`;
      case 'transferring': return `Transferring ${step.label} (${step.current}/${step.total})...`;
      case 'revoking': return `Revoking approval for ${step.label} (${step.current}/${step.total})...`;
      case 'done': return `Done: ${step.success} transferred${step.failed > 0 ? `, ${step.failed} failed` : ''}`;
      default: return null;
    }
  })();

  const progressPercent = (() => {
    switch (step.type) {
      case 'deploying': return 5;
      case 'approving': return 10 + ((step.current / step.total) * 30);
      case 'transferring': return 40 + ((step.current / step.total) * 55);
      case 'revoking': return (step.current / step.total) * 100;
      case 'done': return 100;
      default: return 0;
    }
  })();

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h3 className="text-sm font-bold">Transfer Details</h3>
          <div className="flex items-center gap-1.5">
            {hasNFTs && (
              <Badge variant="secondary" className="text-[11px]">
                <Image className="w-3 h-3 mr-1" />
                {selectedNFTs.length} NFT{selectedNFTs.length !== 1 ? 's' : ''}
              </Badge>
            )}
            {hasTokens && (
              <Badge variant="secondary" className="text-[11px]">
                <Coins className="w-3 h-3 mr-1" />
                {selectedTokens.length} Token{selectedTokens.length !== 1 ? 's' : ''}
              </Badge>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Recipient{recipients.length > 1 ? 's' : ''}
              </label>
              <div className="flex items-center gap-1">
                <label className={`inline-flex items-center h-6 text-[11px] px-2 rounded-md cursor-pointer hover:bg-accent hover:text-accent-foreground transition-colors ${isWorking ? 'pointer-events-none opacity-50' : ''}`}>
                  <Upload className="w-3 h-3 mr-1" />
                  CSV
                  <input
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleCSVImport}
                    disabled={isWorking}
                    className="hidden"
                    data-testid="input-csv-import"
                  />
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={addRecipient}
                  disabled={isWorking}
                  className="h-6 text-[11px] px-2"
                  data-testid="button-add-recipient"
                >
                  <Plus className="w-3 h-3 mr-1" />
                  Add
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              {recipients.map((r, idx) => {
                const valid = r.address && isAddress(r.address);
                const isSelf = valid && r.address.toLowerCase() === ownerAddress.toLowerCase();
                const isValidRecipient = valid && !isSelf;
                const assignedCount = hasNFTs && isMultiRecipient ? (nftsPerRecipient[r.id]?.length || 0) : 0;
                const isExpanded = expandedRecipient === r.id;
                return (
                  <div key={r.id} className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Input
                        placeholder="0x..."
                        value={r.address}
                        onChange={e => updateRecipientAddress(r.id, e.target.value)}
                        disabled={isWorking}
                        className="font-mono text-sm flex-1"
                        data-testid={`input-recipient-${idx}`}
                      />
                      {recipients.length > 1 && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeRecipient(r.id)}
                          disabled={isWorking}
                          data-testid={`button-remove-recipient-${idx}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                    {r.address && !valid && (
                      <p className="text-[11px] text-destructive flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        Invalid address
                      </p>
                    )}
                    {isSelf && (
                      <p className="text-[11px] text-destructive flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        Cannot send to yourself
                      </p>
                    )}

                    {isValidRecipient && hasNFTs && isMultiRecipient && (
                      <div className="ml-1">
                        <button
                          type="button"
                          className="flex items-center gap-1 text-[11px] text-muted-foreground py-0.5"
                          onClick={() => setExpandedRecipient(isExpanded ? null : r.id)}
                          data-testid={`button-expand-nfts-${idx}`}
                        >
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          <span className="font-medium">{assignedCount} NFT{assignedCount !== 1 ? 's' : ''}</span>
                          <span>assigned</span>
                        </button>

                        {isExpanded && (
                          <div className="mt-1 bg-muted/40 rounded-md p-2 space-y-1 max-h-40 overflow-y-auto">
                            {(nftsPerRecipient[r.id] || []).length === 0 && (
                              <p className="text-[10px] text-muted-foreground italic py-1">No NFTs assigned</p>
                            )}
                            {(nftsPerRecipient[r.id] || []).map(nft => {
                              const nftKey = makeKey(nft.contractAddress, nft.tokenId);
                              const otherRecipients = validRecipients.filter(vr => vr.id !== r.id);
                              return (
                                <div
                                  key={nftKey}
                                  className="flex items-center justify-between gap-2 py-0.5"
                                >
                                  <span className="text-[11px] truncate min-w-0">
                                    {nft.name || `#${nft.tokenId}`}
                                    <span className="text-muted-foreground ml-1">
                                      ({nft.collectionName || nft.contractAddress.slice(0, 8)})
                                    </span>
                                  </span>
                                  {otherRecipients.length > 0 && (
                                    <select
                                      className="text-[10px] bg-transparent border border-border rounded px-1 py-0.5 text-muted-foreground cursor-pointer shrink-0"
                                      value=""
                                      onChange={e => {
                                        if (e.target.value) reassignNFT(nftKey, e.target.value);
                                      }}
                                      data-testid={`select-reassign-${nft.tokenId}`}
                                    >
                                      <option value="">Move to...</option>
                                      {otherRecipients.map((or, orIdx) => (
                                        <option key={or.id} value={or.id}>
                                          {or.address.slice(0, 6)}...{or.address.slice(-4)}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {hasNFTs && isMultiRecipient && hasValidRecipient && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={splitNFTsEvenly}
                disabled={isWorking}
                data-testid="button-split-evenly"
              >
                <Shuffle className="w-3.5 h-3.5 mr-1.5" />
                Split NFTs Evenly
              </Button>
              <span className="text-[11px] text-muted-foreground">
                {validRecipients.map((r, i) => {
                  const count = nftsPerRecipient[r.id]?.length || 0;
                  return `${r.address.slice(0, 6)}: ${count}`;
                }).join(' / ')}
              </span>
            </div>
          )}

          {hasTokens && hasValidRecipient && !isMultiRecipient && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                Token Amounts
              </label>
              <div className="space-y-2">
                {selectedTokens.map(token => (
                  <div key={token.contractAddress} className="bg-muted/50 rounded-md p-2.5">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-semibold">{token.symbol}</span>
                      {token.isNative && <Badge variant="secondary" className="text-[9px] py-0 px-1">Native</Badge>}
                      <span className="text-[11px] text-muted-foreground">
                        Balance: {token.formattedBalance}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        placeholder="0.0"
                        value={validRecipients[0]?.tokenAmounts[token.contractAddress] || ''}
                        onChange={e => updateTokenAmount(validRecipients[0].id, token.contractAddress, e.target.value)}
                        disabled={isWorking}
                        className="text-sm h-8 flex-1"
                        step="any"
                        min="0"
                        data-testid={`input-amount-${token.symbol}-0`}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-[11px] px-2 shrink-0"
                        onClick={() => updateTokenAmount(validRecipients[0].id, token.contractAddress, token.formattedBalance)}
                        disabled={isWorking}
                        data-testid={`button-max-${token.symbol}`}
                      >
                        MAX
                      </Button>
                    </div>
                    {tokenAmountErrors[token.contractAddress] && (
                      <p className="text-[11px] text-destructive mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {tokenAmountErrors[token.contractAddress]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasTokens && hasValidRecipient && isMultiRecipient && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                Token Amounts per Recipient
              </label>
              <div className="space-y-2">
                {validRecipients.map((r, rIdx) => (
                  <div key={r.id} className="bg-muted/50 rounded-md p-2.5">
                    <div className="flex items-center gap-1.5 mb-2">
                      <span className="text-[11px] font-mono font-medium text-foreground">
                        {r.address.slice(0, 6)}...{r.address.slice(-4)}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {selectedTokens.map(token => (
                        <div key={token.contractAddress} className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold shrink-0 w-14 truncate">
                            {token.symbol}
                          </span>
                          <Input
                            type="number"
                            placeholder="0.0"
                            value={r.tokenAmounts[token.contractAddress] || ''}
                            onChange={e => updateTokenAmount(r.id, token.contractAddress, e.target.value)}
                            disabled={isWorking}
                            className="text-sm h-8 flex-1"
                            step="any"
                            min="0"
                            data-testid={`input-amount-${token.symbol}-${rIdx}`}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {selectedTokens.map(token => (
                  tokenAmountErrors[token.contractAddress] ? (
                    <p key={token.contractAddress} className="text-[11px] text-destructive flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      {tokenAmountErrors[token.contractAddress]}
                    </p>
                  ) : null
                ))}
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="bg-destructive/10 rounded-md p-2.5 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-destructive mt-0.5 shrink-0" />
              <p className="text-[11px] text-destructive leading-relaxed">{errorMessage}</p>
            </div>
          )}

          {hasValidRecipient && !isWorking && step.type === 'idle' && (
            <div className="bg-muted/50 rounded-md p-2.5">
              <div className="flex items-start gap-2">
                <Zap className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                <div className="text-[11px] text-muted-foreground leading-relaxed">
                  {hasNFTs && validRecipients.length === 1 && selectedNFTs.length > 1 && (
                    <span>
                      <span className="font-medium text-foreground">Batch NFT mode:</span>{' '}
                      {selectedNFTs.length} NFTs across {uniqueCollections} collection{uniqueCollections !== 1 ? 's' : ''}.{' '}
                    </span>
                  )}
                  {hasNFTs && isMultiRecipient && (
                    <span>
                      <span className="font-medium text-foreground">Multi-recipient:</span>{' '}
                      NFTs distributed across {validRecipients.length} wallets.{' '}
                    </span>
                  )}
                  Sending to {validRecipients.length} recipient{validRecipients.length !== 1 ? 's' : ''}.
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              onClick={handleTransfer}
              disabled={!canSend}
              className="flex-1 min-w-[140px]"
              data-testid="button-send"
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
                  Send Assets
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
