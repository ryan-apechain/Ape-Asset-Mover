# ApeChain Asset Batch Transfer Tool

## Overview
A web3 dApp built on ApeChain (Chain ID: 33139) that allows users to connect their wallet and batch-transfer NFTs and ERC20 tokens from multiple collections to one or more ApeChain wallet addresses. Designed for users who need to move large numbers of assets between wallets.

## Architecture
- **Frontend**: React + Vite + TailwindCSS + shadcn/ui
- **Wallet**: RainbowKit + wagmi + viem
- **Backend**: Express.js (proxy for ApeScan API and Alchemy for tokens)
- **Chain**: ApeChain (Arbitrum Orbit L3, Chain ID 33139)
- **NFT Data**: Fetched via ApeScan API (Etherscan-compatible)
- **Token Data**: Fetched via Alchemy API (getTokenBalances + getTokenMetadata)

## Key Files
- `client/src/App.tsx` - Root app with RainbowKit/wagmi providers
- `client/src/lib/wagmiConfig.ts` - ApeChain chain definition and wagmi config factory
- `client/src/lib/erc721Abi.ts` - ERC-721 ABI for NFT transfers
- `client/src/lib/erc20Abi.ts` - ERC-20 ABI for token transfers
- `client/src/lib/batchTransferContract.ts` - Batch NFT transfer contract ABI/bytecode
- `client/src/pages/Home.tsx` - Main asset transfer page with NFT/Token tabs
- `client/src/components/Header.tsx` - App header with wallet connect
- `client/src/components/NFTCard.tsx` - Individual NFT display card
- `client/src/components/TokenCard.tsx` - Individual ERC20 token display card
- `client/src/components/CollectionGroup.tsx` - NFTs grouped by collection
- `client/src/components/TransferPanel.tsx` - Multi-recipient transfer form with NFT batch + ERC20 support
- `client/src/components/EmptyState.tsx` - Empty/not-connected states
- `client/src/components/ChainGuard.tsx` - Chain verification guard
- `client/src/types/nft.ts` - NFT and Token TypeScript types
- `server/routes.ts` - API routes (/api/config, /api/nfts/:address, /api/tokens/:address)

## Transfer Logic
- **Single-recipient NFT batch**: Deploys/reuses a batch transfer contract, approves collections, then calls batchTransfer in one tx
- **Multi-recipient NFTs**: Sequential individual safeTransferFrom calls via walletClient
- **ERC20 tokens**: Sequential transfer calls via walletClient with amount per recipient
- **Mixed transfers**: Handles both NFTs and tokens in a single transfer session

## Branding
- ApeCo brand: Primary blue #0025E0, DM Sans font family
- Dark mode support with proper theming

## Environment
- `WALLETCONNECT_PROJECT_ID` - Required secret for RainbowKit wallet connection
- `ALCHEMY_API_KEY` - Required secret for Alchemy token data API
- Backend serves project ID via `/api/config` endpoint
