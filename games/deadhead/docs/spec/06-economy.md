# 6. The economy

Prices and jobs come from a running economy. Money is in **marks** (Q12).

## 6.1 Goods
Cargo is measured in tons. Seventeen goods:

| Group | Goods | Usual trouble |
|---|---|---|
| Food | Grain, livestock, rations | Livestock needs feed and quarantine papers, and the crew can smell it |
| Raw | Ice, ore, fuel, chemicals | |
| Made | Metals, machinery, electronics, textiles, ship parts | |
| Wanted | Medicine, liquor, luxuries, arms, narcotics | Often licensed or banned (SPEC 5.3) |

Rations, fuel, and ship parts are also the ship's own supplies (SPEC 8.7): the same stuff, bought at the same price.

## 6.2 Production and consumption
- Each port has **industries** by its resources and history: farm, ranch, ice works, mine, refinery, foundry, factory, laboratory, mill, distillery, shipyard. An industry turns inputs into outputs each day in proportion to its size, and stalls without inputs.
- A port's **population** consumes food, textiles, medicine, liquor, and luxuries each day.
- Each port keeps a **stock** and a **target stock** (about 30 days of its use or output) per good.

## 6.3 Prices
A good's price is its base price times a factor read from the ratio of stock to target, along a fixed piecewise-linear curve (no `pow`, SPEC 17.3):

| Stock ÷ target | 0 | 0.5 | 1 | 2 | 4 or more |
|---|---|---|---|---|---|
| Price factor | 3.0 | 1.6 | 1.0 | 0.6 | 0.4 |

The port buys 8% under and sells 8% over that price *(tuning)*; the owner's tariff is added on licensed goods. The captain's own trades move the stock, so selling a full hold lowers the price as it sells.

## 6.4 Background traffic
The captain is not the only hauler. Each day, along every route and lane, a fraction of each good flows from the cheaper end to the dearer. Embargoes, wars, and piracy cut the flow on the routes they touch, and that is why a blockaded port pays well. Traffic keeps the economy stable when the player ignores it and stops any one trade route from paying forever.

**The bunkering reserve (Q22).** Every port keeps one: when its fuel stock is dry (under a ton) it still sells fuel, out of the reserve, at about 3× the usual price *(tuning: 300% of the base price, plus the spread; what the price curve asks at an empty stock)*. The reserve has no bottom and doesn't move the market. Fuel's 3× traffic rate and its exemption from embargoes stay (*provisional*, SPEC 20). Being stranded may come back with M3's tow and adrift chain.

## 6.5 What the captain knows
The market tab shows a port's live prices only while docked there. For every other port the captain knows the prices as of their last visit, with the date shown, plus whatever rumours and bought market reports say (SPEC 14.2). Old numbers are shown as old.

## 6.6 Port services
What a port offers follows its size and kind:

| Service | Where | Notes |
|---|---|---|
| Dock | Everywhere | Fee per started day by size, 20–120 marks *(tuning)* |
| Medical stores | Every dock office | 40 a pack *(tuning)*, to the cabinet's room (SPEC 8.7) |
| Fuel, rations | Everywhere fuel or food is in stock | At the market price; a starved port may refuse rations, but fuel comes from the bunkering reserve (6.4) |
| Market | Size 2+ | SPEC 6.3 |
| Jobs board | Size 2+ | SPEC 7.1 |
| Bar | Everywhere | Hiring (SPEC 12.5), rumours (SPEC 14.2) |
| Yard | About a third of ports | Repairs, overhauls, fittings, ships (SPEC 8.10) |
| Office | Ports with an authority | Fines, permits, the captain's sheet (SPEC 13); every dock office wires a mortgage payment (SPEC 7.3) |
| Back room | Ports under a government that bans a good | Found from the market board's margin, never named by the dock office (6.8) |
| Lender | A few large ports | SPEC 7.3 |
| Doctor | Size 3+ | Treats wounds for a fee (SPEC 11.5) |

## 6.7 Starting numbers
All *(tuning)*; the bot's reports decide them (SPEC 17.7). The intent is pillar 2.3: a careful captain doing only honest contracts about breaks even after wages and the payment.

| | |
|---|---|
| Fuel | About 10 marks a unit; a Dray burns 10 a day at cruise |
| Rations | About 8 marks a person-day |
| Freight rate on a contract | 24 marks per ton per day of distance (M1b's 12, doubled by the Q21 retune; couriers 500 + 140 a day and fares 240 + 90 a day with it) |
| Margin on a well-chosen speculative load | 15–40% of its cost |
| Smuggling premium | A banned good at 2–4 times its legal value in the back room (6.8) |

The Q21 retune (2026-11-30): with wires from any port, the bunkering reserve, and bot v2, the median of 20 runs still couldn't keep up the payment at 12; at 18-20 half pay off (a coin toss); at 24 (couriers and fares in proportion) 13 of 20 pay off, in a median of 12 months, and 7 are repossessed. Tight, not easy. 2.3's "about break even after wages" is judged again at M2.

## 6.8 The back room
Built early, in M1b's follow-up (SPEC 20, 2026-11-30). Where a port's government bans a good, the market board has a pencilled note in its margin; following it finds the back room, a fence over a chandler's (SPEC 18.6), and it stays found.

- **Banned goods** are bought and sold at a smuggler's price: their legal value (the base price by the stock, 6.3) times 200% + 40% a point of strictness *(tuning)*, so 2–4×, with the market's spread. The fence deals from the port's own stock, so the price moves ton by ton.
- **Licensed goods** go at the market's price with no duty.
- **Legal goods** aren't the fence's business.
- **Informers:** every deal may be one: 4% + 5% a point of strictness over corruption (the government's, and the port's own far from the capital), kept to 2–30% *(tuning)*. The deal goes through and a charge goes on the sheet (SPEC 13.3); wanted, she is arrested on the spot.
