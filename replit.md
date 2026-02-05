# ApeChain NFT Batch Transfer Tool

## Overview
A web3 dApp built on ApeChain (Chain ID: 33139) that allows users to connect their wallet and batch-transfer NFTs from multiple collections to another ApeChain wallet address. Designed for users who need to move large numbers of assets between wallets.

## Architecture
- **Frontend**: React + Vite + TailwindCSS + shadcn/ui
- **Wallet**: RainbowKit + wagmi + viem
- **Backend**: Express.js (proxy for ApeScan API to fetch NFTs)
- **Chain**: ApeChain (Arbitrum Orbit L3, Chain ID 33139)
- **NFT Data**: Fetched via ApeScan API (Etherscan-compatible)

## Key Files
- `client/src/App.tsx` - Root app with RainbowKit/wagmi providers
- `client/src/lib/wagmiConfig.ts` - ApeChain chain definition and wagmi config factory
- `client/src/lib/erc721Abi.ts` - ERC-721 ABI for NFT transfers
- `client/src/pages/Home.tsx` - Main NFT transfer page
- `client/src/components/Header.tsx` - App header with wallet connect
- `client/src/components/NFTCard.tsx` - Individual NFT display card
- `client/src/components/CollectionGroup.tsx` - NFTs grouped by collection
- `client/src/components/TransferPanel.tsx` - Transfer form and progress
- `client/src/components/EmptyState.tsx` - Empty/not-connected states
- `client/src/types/nft.ts` - NFT TypeScript types
- `server/routes.ts` - API routes (/api/config, /api/nfts/:address)

## Branding
- ApeCo brand: Primary blue #0025E0, DM Sans font family
- Dark mode support with proper theming

## Environment
- `WALLETCONNECT_PROJECT_ID` - Required secret for RainbowKit wallet connection
- Backend serves project ID via `/api/config` endpoint
