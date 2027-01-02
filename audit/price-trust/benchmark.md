# Price engine: before and after

Data as saved 2027-01-02. Old engine: `origin/master`. Made by `python audit/price-trust/compare.py`.

Typical miss = the middle one, either direction. Runs = the direction, plus means too high. Each price uses only what was
known on its day and is scored on the card's next 14 days of sales. Checks are weekly and overlap, so they are not independent.

## English

### The same cards on the same days (the fair comparison)

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| Old engine | 2186 | 11.9% | 18.0% | +2.5% | 44% | 71% |
| New engine | 2186 | 11.9% | 18.0% | +2.5% | 44% | 71% |
| What the card page shows today | 2185 | 14.9% | 22.6% | +6.7% | 36% | 61% |
| TCGplayer alone | 2178 | 18.3% | 26.5% | +12.8% | 29% | 54% |

### Prices the new engine no longer gives (sealed products apart)

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| What the old engine said for them | 28 | 66.2% | 72.9% | +40.1% | 21% | 32% |

28 of 2214 past prices, on 17 cards.

### New engine by price (A$, what it went on to sell for)

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| 1. under 5 | 3 | 29.3% | 30.2% | -29.3% | 0% | 0% |
| 2. 5 to 20 | 133 | 16.2% | 35.6% | -0.3% | 32% | 58% |
| 3. 20 to 50 | 611 | 13.2% | 19.9% | +6.6% | 38% | 67% |
| 4. 50 to 100 | 672 | 10.7% | 15.0% | +0.9% | 48% | 75% |
| 5. 100 to 500 | 689 | 11.3% | 16.0% | +1.5% | 47% | 73% |
| 6. 500 and up | 79 | 9.9% | 15.7% | +2.7% | 51% | 77% |

### New engine by days with a sale

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| 1 or 2 | 133 | 16.0% | 25.9% | +4.2% | 34% | 61% |
| 3 to 5 | 253 | 14.2% | 27.1% | +3.6% | 40% | 62% |
| 6 to 15 | 848 | 12.2% | 17.8% | +4.1% | 44% | 71% |
| over 15 | 953 | 10.9% | 14.7% | +0.1% | 46% | 75% |

### New engine by rarity

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| C | 62 | 9.5% | 14.4% | -0.5% | 52% | 69% |
| DON!! | 87 | 17.6% | 43.9% | +3.9% | 41% | 57% |
| L | 452 | 11.9% | 18.6% | +2.8% | 43% | 73% |
| PR | 106 | 12.6% | 16.5% | -3.6% | 42% | 74% |
| R | 502 | 11.7% | 16.2% | +3.5% | 42% | 71% |
| SEC | 156 | 12.6% | 15.6% | +1.1% | 44% | 68% |
| SR | 776 | 11.4% | 16.8% | +2.6% | 45% | 72% |
| TR | 36 | 11.6% | 12.8% | -2.8% | 47% | 81% |
| UC | 10 | 24.2% | 44.7% | +24.2% | 10% | 20% |

## Japanese

### The same cards on the same days (the fair comparison)

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| Old engine | 314 | 19.8% | 35.1% | +9.5% | 33% | 51% |
| New engine | 314 | 19.8% | 35.1% | +9.5% | 33% | 51% |
| What the card page shows today | 285 | 20.4% | 36.0% | +9.6% | 32% | 50% |

### Prices the new engine no longer gives (sealed products apart)

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| What the old engine said for them | 305 | 26.9% | 53.2% | +2.4% | 22% | 39% |

305 of 619 past prices, on 196 cards.

### New engine by price (A$, what it went on to sell for)

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| 1. under 5 | 20 | 77.5% | 102.7% | +77.5% | 10% | 15% |
| 2. 5 to 20 | 124 | 23.5% | 37.2% | +17.5% | 22% | 41% |
| 3. 20 to 50 | 85 | 14.9% | 32.5% | +8.9% | 39% | 56% |
| 4. 50 to 100 | 48 | 14.2% | 20.2% | +2.9% | 44% | 67% |
| 5. 100 to 500 | 29 | 8.0% | 18.1% | +1.1% | 52% | 69% |
| 6. 500 and up | 8 | 9.4% | 12.8% | +7.8% | 62% | 62% |

### New engine by days with a sale

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| 3 to 5 | 144 | 17.9% | 32.1% | +10.1% | 33% | 53% |
| 6 to 15 | 118 | 22.7% | 41.9% | +10.0% | 32% | 47% |
| over 15 | 52 | 16.5% | 28.2% | +3.5% | 35% | 54% |

## Sealed products

| | Prices checked | Typical miss | Average miss | Runs | Within 10% | Within 20% |
|---|---|---|---|---|---|---|
| Old engine, scored on the same unread sales | 60 | 60.8% | 230.0% | +10.7% | 18% | 32% |

204 sealed products had a price resting on sales whose titles nobody had read (packs, cases, Japanese boxes and single cards among them). Now a sealed sale counts only after its own title check; 0 products have such sales so far, and they fill up as the daily job looks them up again.
