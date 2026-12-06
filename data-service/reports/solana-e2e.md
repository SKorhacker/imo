# Solana devnet: full loop — 2026-12-06T16:48:53.277Z

Local server, real CoinGecko prices, real Solana **devnet**, bets closing after **1 minute** (prod: 24 h). Payer `2184oV8FEyEqjaEXdeu1EXMECFvgCFaFpRD9sKZkmevY`.

- Bets anchor: memo `imo:v1:bets:5:5024ff490bfa9539521d5e9d6580b846b2020d501aa9874a7867f8d88e39a1f7` (slot 530167574) → https://explorer.solana.com/tx/3yLVmS7YwP4sdULetc5VJsrZZGGnB4V7uZeAJmBSqrWsjWuFcWjxbawhJAEds4G3RQ1G594EqZPxuAF4C84eLkMC?cluster=devnet
- Settlement anchor: memo `imo:v1:settle:5:b715db11e41aec951b19980677a7aac0ff85588b9fa7365a24b0a24e0e384ac7` (slot 530167824) → https://explorer.solana.com/tx/32NVG8AR4PTdQRubBXQwEnUNpxL8q1utNZXYtnY8wG1jkA1n6QvBdcDrmUfewCbJL4FMiEKMUiM8fF9LD1TMt74H?cluster=devnet
- Each line checked **from the Solana RPC**: commitment recomputed from the bet → Merkle proof → root in the bet memo; close leaf recomputed → proof → root in the settlement memo; close price dated ≤ closeAt.

| card | bet | frozen price | close price | move | checks | Solana |
|---|---|---:|---:|---:|:---:|---|
| bitcoin | up | 46706.95008168016 | 46655.79673412168 (fresh) | -0.110 % | ✅ | [bet](https://explorer.solana.com/tx/3yLVmS7YwP4sdULetc5VJsrZZGGnB4V7uZeAJmBSqrWsjWuFcWjxbawhJAEds4G3RQ1G594EqZPxuAF4C84eLkMC?cluster=devnet) · [close](https://explorer.solana.com/tx/32NVG8AR4PTdQRubBXQwEnUNpxL8q1utNZXYtnY8wG1jkA1n6QvBdcDrmUfewCbJL4FMiEKMUiM8fF9LD1TMt74H?cluster=devnet) |
| ethereum | down | 1453.94116495705 | 1452.5746036549479 (fresh) | -0.094 % | ✅ | [bet](https://explorer.solana.com/tx/3yLVmS7YwP4sdULetc5VJsrZZGGnB4V7uZeAJmBSqrWsjWuFcWjxbawhJAEds4G3RQ1G594EqZPxuAF4C84eLkMC?cluster=devnet) · [close](https://explorer.solana.com/tx/32NVG8AR4PTdQRubBXQwEnUNpxL8q1utNZXYtnY8wG1jkA1n6QvBdcDrmUfewCbJL4FMiEKMUiM8fF9LD1TMt74H?cluster=devnet) |
| binancecoin | up | 460.771523137671 | 460.35539873593217 (fresh) | -0.090 % | ✅ | [bet](https://explorer.solana.com/tx/3yLVmS7YwP4sdULetc5VJsrZZGGnB4V7uZeAJmBSqrWsjWuFcWjxbawhJAEds4G3RQ1G594EqZPxuAF4C84eLkMC?cluster=devnet) · [close](https://explorer.solana.com/tx/32NVG8AR4PTdQRubBXQwEnUNpxL8q1utNZXYtnY8wG1jkA1n6QvBdcDrmUfewCbJL4FMiEKMUiM8fF9LD1TMt74H?cluster=devnet) |
| ripple | down | 0.7837146903137132 | 0.7828166983967565 (fresh) | -0.115 % | ✅ | [bet](https://explorer.solana.com/tx/3yLVmS7YwP4sdULetc5VJsrZZGGnB4V7uZeAJmBSqrWsjWuFcWjxbawhJAEds4G3RQ1G594EqZPxuAF4C84eLkMC?cluster=devnet) · [close](https://explorer.solana.com/tx/32NVG8AR4PTdQRubBXQwEnUNpxL8q1utNZXYtnY8wG1jkA1n6QvBdcDrmUfewCbJL4FMiEKMUiM8fF9LD1TMt74H?cluster=devnet) |
| solana | up | 62.66298845982305 | 62.52095728430993 (fresh) | -0.227 % | ✅ | [bet](https://explorer.solana.com/tx/3yLVmS7YwP4sdULetc5VJsrZZGGnB4V7uZeAJmBSqrWsjWuFcWjxbawhJAEds4G3RQ1G594EqZPxuAF4C84eLkMC?cluster=devnet) · [close](https://explorer.solana.com/tx/32NVG8AR4PTdQRubBXQwEnUNpxL8q1utNZXYtnY8wG1jkA1n6QvBdcDrmUfewCbJL4FMiEKMUiM8fF9LD1TMt74H?cluster=devnet) |

**All checks pass.**

Data by CoinGecko API
