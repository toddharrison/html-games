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

## 6.5 What the captain knows
The market tab shows a port's live prices only while docked there. For every other port the captain knows the prices as of their last visit, with the date shown, plus whatever rumours and bought market reports say (SPEC 14.2). Old numbers are shown as old.

## 6.6 Port services
What a port offers follows its size and kind:

| Service | Where | Notes |
|---|---|---|
| Dock | Everywhere | Fee per started day by size, 20–120 marks *(tuning)* |
| Fuel, rations | Everywhere fuel or food is in stock | At the market price; a starved port may refuse |
| Market | Size 2+ | SPEC 6.3 |
| Jobs board | Size 2+ | SPEC 7.1 |
| Bar | Everywhere | Hiring (SPEC 12.5), rumours (SPEC 14.2) |
| Yard | About a third of ports | Repairs, overhauls, fittings, ships (SPEC 8.10) |
| Office | Ports with an authority | Fines, permits, the captain's sheet (SPEC 13) |
| Lender | A few large ports | SPEC 7.3 |
| Doctor | Size 3+ | Treats wounds for a fee (SPEC 11.5) |

## 6.7 Starting numbers
All *(tuning)*; the bot's reports decide them (SPEC 17.7). The intent is pillar 2.3: a careful captain doing only honest contracts about breaks even after wages and the payment.

| | |
|---|---|
| Fuel | About 10 marks a unit; a Dray burns 10 a day at cruise |
| Rations | About 8 marks a person-day |
| Freight rate on a contract | About 12 marks per ton per day of distance |
| Margin on a well-chosen speculative load | 15–40% of its cost |
| Smuggling premium | 2–4 times the freight rate |
