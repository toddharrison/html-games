# 13a. The law, as built at M4a (provisional, SPEC 20 2026-11-30 "made while building M4a")

Part of [13-law.md](13-law.md). Every number is *(tuning)*, in `src/content/law.ts`; the rest of SPEC 13 stands as the design. M4b (patrols, chases, the inspection in transit, running and fighting) is built: [15-trouble-built.md](15-trouble-built.md).

## Authorities and sheets (13.1, 13.3)
- A sheet per authority: `p<place>` a port's own (a harbour office; a local port has only this one, a haven none), `s<system>:<polity>` a system's under a government (the marshal's office), `g<polity>` a government's (its courts).
- **Charges are laid at the port** where they happen (the back room's informer, the inspection's finds). **Travel**, checked daily: after `max(1, the government's reach)` days, a port's charge of 3+ is copied to its system's sheet; a system's of 4+ to its government's; a government's of 4+ to each allied government's (no further). Nothing travels from a local port. A copy keeps the charge's `root`.
- **Standing at a port** is the worst of the sheets over it; the arrest's penalty is decided from that sheet. **Fines** at a port are every open charge before its authorities, each root once (200 × severity²); paying clears every copy of them, everywhere. Lapsing (13.3) is per sheet.
- **Held** for fines is by place (the berth she was arrested at).
- **Notices** (18.6): wanted or hunted by an authority with a port in this system, her bill is on the dock office's sheet slip; hands in that system ask 25% more (wage and share).

## The inspection at a berth (13.4, 13.5)
- At a port under a government only, **at every berth** (user, 2026-12-02): **the declaration**, a paper listing the goods aboard, the open hold's ticked; the captain ticks what she declares and signs it. A free port asks for none.
- **The check**, rolled as the paper is handed over and shown only once it is signed: the M1b+ chance (5% + 10% a point of strictness + 10% a point of standing, 5-95%; wanted: certain; a new master's first cargo with the shipper's slip out: certain, SPEC 4.5.1). Not checked: stamped and waved through on her word, lie and all. Wanted (and no forged registry): **arrested on contact**, what is in plain sight charged and seized.
- Checked, they read it over and **mean to come aboard**, and she answers (the goods as signed):
  - **Comply**: the inspectors come aboard.
  - **Bluff**: Talking, 50% + 15% a level of Talking over strictness (+10% the smuggler), 5-95%. Believed: they read the declaration only (declared banned goods are charged and seized; nothing else is looked at). Not: thoroughness +1, aboard.
  - **Bribe**: an envelope of 150 + 100 a point of strictness; taken at 10% + 15% a point of corruption (the port's far-from-capital too) + 10% a level of Talking − 10% a point of strictness, 5-95%: waved through, nothing looked at. Refused: a charge (*offering a bribe*, 2), thoroughness +1, aboard. The money goes only if it is taken.
- **Thoroughness** 0-5: strictness + the standing's step (flagged 1, wanted 2, hunted 3) + 1 for an informer's tip-off (the back room's informer tips her government; used up at its next inspection) + 1 for a failed answer.
- **Aboard**: two inspectors walk from the lock to the hold's tie-downs and look for 20 s at the open hold, then at each compartment, then walk back. The calendar stands still in port while they walk, as it does for the crew; nothing but pause and speed is taken meanwhile.
- **The open hold**: banned goods are charged (small 2, a load 3) and seized; her own licensed goods bought in the back room (`dark`) need a permit for this government, or *a licensed good without the duty* (1); a forged permit is seen through at 10% + 15% a point of strictness over its quality (5-90%): *forged papers* (3), the permit taken. **The papers**: a forged registry is seen through the same way (3). **The people**: a hand whose past is *wanted* by this government (or a *deserter* from its navy) is taken off in cuffs (they stay in the sector, with a grudge); *harbouring* (3) if the captain knew their past.
- **Each compartment** is found at 30% + 15% × (thoroughness − concealment), 5-95%; concealment is its grade, +1 for livestock in the open hold, +1 for the smuggler. Found, its goods are judged as the open hold's.
- **A false declaration**: anything charged that was left off the form adds 2, once.
- Charges laid: **the arrest** (13.6) with the notice of seizure (what was found, compartments opened, a false declaration, hands taken off, the sum, the fine, the days). None: a clean log line.
- **Delivery waits**: the cargo is handed over (and an impound and collectors come) only once the inspection is done or its notice read.
- **The mail on the declaration** (2026-12-04, the user's playtest): the sacks aboard are listed in their own part, by where they are for; goods hidden in the sacks count as aboard for a false declaration.
- A hand with the line *keeps their word* takes a false declaration (anything aboard left off) badly.

## Papers and hiding places (13.7)
- **Permits** at a government's dock office (the sheet slip), per licensed good, 300 marks for 180 days. A permit makes her own back-room licensed goods legal at inspection under that government. Goods bought at the market have paid their duty and need none; a shipper's goods carry the shipper's papers.
- **Forgeries** from the back room's fence (a contact's, from M5): a permit for a licensed good there (150 × quality) or a registry (900 × quality), quality 1 + corruption ÷ 2, 1-3. A forged registry hides her sheets from the check's chance and from arrest on contact, and hides a lien from the impound, until it is seen through.
- **Hidden compartments** at a yard: 6 t, grade 1-3, 400 + 500 a grade, 12 h of yard time, at most two. The smuggler starts with a grade 1 (SPEC 11.4).
- **Stowing**: cargo moved into a compartment or out at the hold's tie-downs by someone standing there, 6 minutes a ton at full cargo gear (a quarter speed at worst); in port its hours are charged. The cargo gear wears a hundredth of a point a ton it handles: bought, sold, loaded, delivered, stowed (SPEC 8.4).

## Impound and collectors (7.3, 7.3.1, 13.6)
- **A lien** (the mortgage at two missed, or a loan pledged on a second claim and in default) **impounds** her at a berth under the creditor's government (the one over the creditor's base): the notice of impound; she can't cast off until what is due is paid (at a desk or by wire); the dock fee runs.
- **Collectors**: a loan in default whose creditor is based in this system has two of its people at the berth (after customs): they want what is due and 10% for coming. Pay; hand over her own cargo at the port's price (what it doesn't cover waits for the next berth); or turn them away: they take cargo, then cash, and the captain takes 35 harm, her name with lenders −10. They come while anything is due. In transit (a collector's ship on the scope) came at M4b ([15-trouble-built.md](15-trouble-built.md)); at the berth they can now be fought (SPEC 15.1).
