# Ships: the approved sketches (M1s)

The ship design pass of 2026-11-29 (decisions in `spec/20-decisions.md`; milestone M1s in `spec/19-milestones.md`). Working notes from the pass, kept as written; the spec sections are the rules, these are the drawings. One tile is 1 m; bow up; decks share one coordinate frame, so ladders line up.

## The Dray (v5)


User direction, in order given: current Dray too big / Traveller-scale; wants a *Firefly feel* (mood only; SPEC 3.2 forbids its designs); full of equipment, tight spaces; large hold; tall rooms with catwalks; equipment larger than 1x1; decks may differ in size; an interesting hull shape, not a cylinder; external systems shown on the hull, maintained at stations (docked); fixtures list their blocked squares (any shape, not rectangles); ship SQUAT, not long, so it fits the window as the game's play area and looks better; cargo hold not long and narrow; external superstructures. "We'll continue to enhance."

Feel: lopsided and crammed; mess is the heart, opening straight onto the hold gallery; hold is the front door and commons; engine room a den. Steer clear: stern ramp, ladder-down-hatch cabins, small craft on the hold's upper level, bird hull, glowing core.
Size: each deck within 21x27 (with superstructure); side by side ~44x27 tiles -> ~21 px tiles at 1366x768 (M0: 16 px). Hold 13x10 floor, aft 4 rows two decks high under the gallery.

Plan of work (separate commits):
1. Spec: SPEC 8.1/8.9 (small living spaces, hold and drive dominate, machinery rooms are machines with walkways, squat hull sized to the screen, superstructure) + dated decision row; external systems (SPEC 8.4-8.6, M3). DECIDED by user 2026-11-29: EVA in flight is allowed (suit from the suit lockers, out through the airlock, walk the hull/superstructure to the external fixture; slower and riskier than docked, where a dock gantry reaches it). Record as a decision row, not a question; details (risk, tether, time) are M3 tuning.
2. Format: fixtures {id, kind, deck, x, y, shape: string[] ('X' blocked, '.' not part; any shape), component?, external?, use:[{x,y,facing}] (may sit inside shape)} replace stations + footprints. Tiles: `~` open (unwalkable; draws the deck below), `=` catwalk, `%` superstructure (struts, sponsons, booms; unwalkable, outside the hull). Decks of different sizes. Tests: no blocked tile on wall/door/ladder, no overlaps, every use spot reachable, external fixtures sit on/next to superstructure or hull.
3. Redraw the Dray; regenerate goldens; update tour.

Interior (uppercase blocks walking): P pilot console 3x1, o seat, E breakers, B bed 2x1, d desk, l locker, W head 2x1, N bunk 2x1 (2 berths), M med cot 2x1, m med cabinet, C counter, S stove, T table 3x2, F cold store, = catwalk, ~ open to hold, g crane controls, H ladder, + door, O outer/cargo door, I sensor racks, w bench, R spares racks, k tool chest, U suit lockers, Y scrubbers, V water tanks, A air plant, X reactor 3x2, Q power board, D drive.
External: % superstructure; s sensor dish (chin) / sensor mast (dorsal, gallery), a comms mast, t thrusters on wing stubs and hold sponsons, c cargo derrick (boom folded along the port flank, swings out over the cargo doors), r radiator fins on booms, d drive bell.

v5 adds (user: "no external wings, engines, atmo entry things, landing gear... a ton of missing systems"):
External/structural systems proposed as components (each a group of fixtures; a fault names one fixture):
 Drive (internal + twin bells d) | Reactor (internal) | Cooling (roof radiator array r, over the engine section on the UPPER deck's plan) | Fuel system (saddle tanks f on struts, lines) | Thrusters/RCS (t: nose, outriggers, wingtips, aft) | Lift engines (L, four, in corner sponsons: landing, hover) | Airframe (stub wings v, elevons e) | Heat shield (nose cap h, belly plating; wears per atmospheric entry) | Landing gear (G wells inside: nose well in sensor bay, two main wells in the hold's aft corners) | Docking collar (j, on the airlock) | Life support | Power (breakers, board) | Helm & autopilot | Sensors (racks, dorsal mast s) | Comms (console, mast a, beacon/transponder b) | Hull | Cargo gear (derrick c, crane g) | hardpoints phase 2.
Approach by port kind (CONFIRMED by user 2026-11-29: ships land; sent to the M1a agent to tag ports entry/powered/dock): world with air -> entry + landing (heat shield, airframe, lift, gear); airless body -> powered landing (lift, gear, RCS); station -> dock (collar, RCS).
Both decks drawn on one 25-wide coordinate frame (ladders align); renderer trims empty margins. Format needs per-deck origin or a shared frame.

     UPPER DECK                    LOWER DECK
 0                                         hhhhh          
 1            #####                        #####          
 2           ##PPP##                       #IGI#          
 3      b%   #.o.o.#%a                  t%##...##%t   ff  
 4           #E....#                  ######+########%ff  
 5       ######+########           ff #wwRR#.#UUU#..# ff  
 6    t%%#BB.d#.#NN..NN#%%t        ff%#....+.+...+..Ojj   
 7    t%%#....+.+......#%%t        ff #k..R#.#...#..#     
 8       #l...#H#l....l#              ######H########     
 9       ######.########           LL%######+########%LL  
10       #MM.m+.+WW#...#           LL #.............# LL  
11       #....#.#..#BB.#              O.............O     
12     c%######+#####+##              O.............O     
13     c #CCSS.......FF#            vv#.............#vv   
14     c #......TTT....#           vvv#.............#vvv  
15     c #......TTT....#          vvvv#.............#vvvv 
16     c #============H#         tvvvv#............H#vvvvt
17     c #~~~~~~~~~~~~=#%s        eeee#.............#eeee 
18       #~~~~~~~~~~~~=#              #GG.........GG#     
19       #~~~~~~~~~~~~g#           LL #GG.........GG# LL  
20       ###############           LL%####+#####+####%LL  
21         rrr%rrr%rrr                #YYY.#XXX..QQ.#     
22         rrr%rrr%rrr              t%#YYY.#XXX.....#%t   
23         rrr%rrr%rrr                #VVAA#...DDD..#     
24         rrr%rrr%rrr                ######...DDD..#     
25             %%%                         ####DDD###     
26                                            dd dd       

## Camera (user 2026-11-29: "make the ship view scrollable, zoomable")
- SPEC 2.2 / 18.2 change: fit-all-decks is the default and the zoom-out limit; Home / double-click empty space returns to it; no deck switching. Zoom fit..~48 px/tile (wheel at cursor, +/-, pinch); pan (middle/right drag, arrows, drag empty space), clamped to the ship. Off-screen events get an edge marker; clicking an alert centres it. Render/UI only; screen->tile through the camera; camera kept in `deadhead/view` (not GameState). Replaces the Bullock column-packing idea.
- Roof surface (user 2026-11-29): a deck's plan shows the roof of the deck below wherever this deck has nothing over that deck's hull: derived from the plans, not authored. Drawn as outside hull plating (dimmer, seams, wear) with external fixtures on it (e.g. the Dray's roof radiators). Walkable only in EVA (plus `%` struts); never in an interior path. The top deck's own roof is shown faintly only while someone is out on it. The belly (heat shield, gear, lift engines) is reached only landed (from the ground) or docked (gantry), never in flight. Derivation goes in the fixture-format commit; EVA pathing in M3.
- Order of commits after M1a: spec (ships, components, landing/EVA, camera) -> camera -> fixture format -> Dray redraw + Whippet/Bullock data -> goldens/tour.


# Whippet and Bullock sketches v1 (2026-11-29; user: "update the other two ships too in the same way"). Built with the Dray redraw or at M3.
# Whippet: belly cargo hatch z (walkable; side doors blocked by wings/lift engines), long swept wings, wing tanks, wing-root lift engines, radiator booms aft, collar j at the airlock.
# Bullock: decks share one frame; ladders (8,13) all three, (20,20) and (24,13) mid-bottom. Hold two decks high under a ring gallery with crane controls g both sides; twin derricks c; six lift engines; stub fins e; four bells; two reactors; roof radiators on the top deck plan.
# Screen fit: Bullock side by side is ~71 tiles wide (~13 px). Proposal: layout packs short decks into columns (top over middle, beside bottom) -> ~16 px; SPEC 18.2 change.

WHIPPET (one deck)
 0           hhh         
 1          #####        
 2       b%##PPP##       
 3        t#.o.o.#t      
 4      s%#E......#%a    
 5       #####+#####     
 6       #BBd#.#NN.#     
 7       #l..+.+..l#     
 8       #####.#####     
 9      v#CS.+.+WW.#v    
10   ffvv#T..#.#...#vvff 
11    vvv#####+#####vvv  
12   vvLL#.........#LLvv 
13  vvvLL#...zz....#LLvvv
14  tvvvv#...zz....#vvvvt
15   eeee#GG.....GG#eeee 
16    eee#GG.....GG#eee  
17       #+####+####     
18   rr% #U#XX....Y#%rr  
19      jO.#XX.DDDY#%rr  
20   rr% #U#QQ.DDD.#%rr  
21       ######DDD##     
22            ddddd      

BULLOCK          DECK 1 (top)                 DECK 2 (middle)              DECK 3 (bottom)
 0                                                                         hhhhh           
 1            #######                                                     #######          
 2           ##PPPPP##                                                    #IIGII#          
 3           #.o.o.o.#                                                 t%##.....##%t       
 4         b%#E.....E#%a                                                #####+#####        
 5         ######+######               #################          ff #UUU..#.#RRRRRR# ff   
 6      t%%#BBd.#.#NN..#%%t            #NN..NN#.#MM.m..#          ff%#.....+.+......#%ff   
 7      t%%#....+.+...l#%%t            #......+.+......#          ff ##+####.#RR..RR# ff   
 8         #l...#H#NN..#               #l....l#H########            jO..#####H########     
 9         ######+######               #wwwRR.#.#RRRRRR#           ##########+##########   
10         #CCSS....FF.#               #k.....+.+......#        LL%#...................#%LL
11         #...TTTT....#               ########+########        LL%#...................#%LL
12         #WW+TTTT....#             c%#===============#%c         #...................#   
13         #############             c #=~~~~~~~~~~~~~=# c         O...................O   
14                                   c #=~~~~~~~~~~~~~=# c         O...................O   
15                                   c #g~~~~~~~~~~~~~g# c         #...................#   
16         rrr%rrr%rrr%r             c #=~~~~~~~~~~~~~=# c      LL%#...................#%LL
17         rrr%rrr%rrr%r             c #=~~~~~~~~~~~~~=# c      LL%#...................#%LL
18         rrr%rrr%rrr%r             c #=~~~~~~~~~~~~~=# c        e#GG...............GG#e  
19         rrr%rrr%rrr%r               #=~~~~~~~~~~~~~=#         ee#GG...............GG#ee 
20         rrr%rrr%rrr%r               #=~~~~~~~~~~~~~H#        tee#GG..............H..#eet
21         rrr%rrr%rrr%r               #===============#           #GG.................#   
22         rrr%rrr%rrr%r               ########+########           ##########+##########   
23         rrr%rrr%rrr%r               #YYY.VVV...AAA.Y#           #XXX..QQ...DDDD..XXX#   
24                                     #YYY.VVVH..AAA.Y#        LL%#XXX......HDDDD..XXX#%LL
25              %s%                    ##.............##        LL%#..........DDDD.....#%LL
26                                      ###############             ##........DDDD...##    
27                                                                    ########DDDD#####    
28                                                                            dddd         

## Notes: ship builder (user 2026-11-29: both, dev tool first; in-game = refit within a hull)
Written into the spec: SPEC 2.2, 8.1-8.3, 8.6, 8.9, 8.12, 18.2-18.3, 19.1 (M1s), the decision rows in 20; the M1s checklist is in [TODO.md](TODO.md) (2026-11-30).

## The Sumpter (v2, 2026-12-06; not yet approved)

The first of the seven classes of the design pass of 2026-12-06 (SPEC 8.9.1). Drawn by hand in `src/content/ships/sumpter.ts`; see her at `http://localhost:5173/builder.html?ship=sumpter` (dev server).

**Every class has a silhouette of its own** (the user, 2026-12-06, of v1: "the ships should look different from each other. maybe for the sumpter a forward and an aft section. with a narrow connection. move the fuel tanks, etc."). v1 was one hull with the house aft and wings amidships, and from above she was the Dray again.

Feel: a pack animal, with a head, a neck, and a body. **Forward, the house,** two decks and blunt-bowed under her heat shield: above, the bridge between the head and the medbay, a cross passage with the ladder, the cabin and the quarters; below, the airlock (the collar at the port bow), the suit room, and the sensor bay across the bow, then the workshop and the mess, which everyone going aft walks through. **The neck** is one passage wide and four long, the fuel in saddle tanks slung either side of it. **Aft, the body,** one deck and wider than the house: the hold 15 x 10 under a flat roof (the derrick down its middle, a radiator either side), then the plant, the engine room with the drive on her centreline, and the reactor in a room of its own. Lift engines on the house's flanks and the body's quarters; wings aft. 25 x 31 with superstructure, seven berths (the cabin's bed and three bunks), 110 bays of cargo floor for 100 t. (She was 25 x 30 with a hold of 9 rows while the squat rule stood at a fifth longer than wide; the user loosened it the same day, "you can also relax some of the length limitations", and the test now allows two fifths.)

```
upper (frame x from 4):
 1   #############
 2 s%#WW#.PPP.#MM#%a
 3   #..#EP.P.#.m#
 4   #+####+###+##
 5   #.....H.....#
 6   ###+####+####
 7   #BB.d#N....N#
 8   #l...#NlNNlN#
 9   #############
10
11
12         b
13
14
15
16   rrrr  c  rrrr
17   rrrr  c  rrrr
18   rrrr  c  rrrr
19   rrrr  c  rrrr
20   rrrr  c  rrrr
21   rrrr  c  rrrr
22   rrrr  c  rrrr
23   rrrr  c  rrrr
lower (frame x from 0):
 0       hhhhhhhhhhhhh
 1      t#############t
 2       #K.#UUU.#IGI#
 3     jjO..+....+...#
 4       ######+######
 5       #wwR#.HCC.SS#
 6    LL%#...+.......#%LL
 7    LL #...#F..TTT.# LL
 8       #kRR#F..TTT.#
 9       ######+######
10          ff#.#ff
11          ff#.#ff
12          ff#.#ff
13          ff#.#ff
14    t########+########t
15     #GG...........GG#
16     #GG...........GG#
17     #J.............J#
18     O...............O
19     O.......g.......O
20     #i.............i#
21   vv#...............#vv
22  vvv#...............#vvv
23 vvvv#...............#vvvv
24 vvvv#...............#vvvv
25 eeee########+########eeee
26  LL%#YYY#.......+...#%LL
27  LL #...+..DDD.Q#XXX# LL
28     #VVA#..DDD.Q#XXX#
29    t#######DDD#######t
30           uu uu
```

Provisional numbers (`CLASSES.sumpter`): hold 100 t, 7 berths, speed 0.85, fuel 14 a day, tank 300, stores 280, upkeep 1.2, price 160,000; racks 10, medical 12.

## The Hackney (v1, 2026-12-06; not yet approved)

The second of the seven (SPEC 8.9.1): a passenger packet. Drawn by hand in `src/content/ships/hackney.ts`; see her at `http://localhost:5173/builder.html?ship=hackney` (dev server). The user, while she was being drawn: "twin hulls side by side might be interesting for one".

Feel: a coach. **Two hulls side by side** with open sky between their bows, joined above by the bridge deck and at the stern by the engine section, so the lower deck is a U and a walk round her is a loop. **To port, the passenger hull,** slim as a railway carriage: the saloon in her bow (the gallery the fares sit in), then five cabins off a side passage, four doubles and a single. **To starboard, the freight hull,** a tile wider: the sensor bay in her bow, a suit locker and the airlock (the collar to starboard, the side the cargo hatches are on), the mail room, a small hold. **Above, the bridge deck:** the bridge thrust forward over the gap, a cross passage with a ladder down into each hull and the head at its port end, then the captain's cabin, the mess, the hands' quarters (two bunks), and the medbay. **At the stern:** a drive in line with each hull, the workshop round the port one, the plant round the starboard one, the reactor between them. One belly tank slung between the hulls; radiators on the hulls' roofs and over the reactor; short wings at the quarters. 24 x 27, fourteen berths (the captain's bed, four in the quarters, nine in the cabins), 28 bays of cargo floor for 25 t.

```
upper (frame x from 3):
 2      #######
 3    s%#.PPP.#%a
 4      #EP.P.#
 5 ########+#########
 6 #W.+H......H.....#
 7 ##+####+####+##+##
 8 #d..#CC.SS#l.l#.m#
 9 #...#.....#...#..#
10 #..l#F.TT.#N.N#.M#
11 #BB.#F.TT.#N.N#.M#
12 ##################
13  rrrr      rrrr c
14  rrrr      rrrr c
15  rrrr      rrrr c
16  rrrr      rrrr c
17  rrrr      rrrr c
18            rrrr c
19   b
20
21       rrrrrr
22       rrrrrr
23       rrrrrr
lower (frame x from 0):
 0    hhhhhh    hhhhhhhh
 1   t######    ########t
 2    #TT..#    #.IGI..#
 3 LL%#TT..#    #......#%LL
 4 LL #....#    #+###### LL
 5    ####+#    #.#U#K.#
 6    #Nl#H#    #H+.+..Ojj
 7    #N.+.#    #.######
 8    ####.#    #.#.lll#
 9    #N.+.#    #.+....#
10    #Nl#.#    #.#....#
11    ####.#    #+######
12    #N.+.#    #......#
13    #Nl#.#ffff#g.....#
14    ####.#ffff#.....J#
15    #N.+.#ffff#......O
16 LL%#Nl#.#    #......O
17 LL ####.#    #.....i#
18    #l.+.#    #....GG#%LL
19    #NN#.#    #....GG# LL
20   v####+########+####v
21  vv#wwR.k#QQRR#V.YYY#vv
22 vvv#.....+....+.....#vvv
23 vvv#.DDDG#XXX.#.DDD.#vvv
24 eee#.DDDG#XXX.#.DDDA#eee
25   t##DDD########DDD##t
26      uuu        uuu
```

Provisional numbers (`CLASSES.hackney`): hold 25 t, 14 berths, speed 1.2, fuel 11 a day, tank 150, stores 420, upkeep 1.1, price 150,000; racks 8, medical 12.

New with her: two room kinds, `stateroom` (painted "Cabin"; `cabin` is the captain's) and `mailRoom`. Mail still rides in the hold (SPEC 7.6): the mail room is a room with lockers until the fleet carries by class (item 7).

## The Tun (v1, 2026-12-06; not yet approved)

The third of the seven (SPEC 8.9.1): a tanker. Drawn by hand in `src/content/ships/tun.ts`; see her at `http://localhost:5173/builder.html?ship=tun` (dev server).

Feel: casks on a stick. **She has no hold to walk:** her cargo is in six casks lying across a spine, three a side (`cargoTank`, 6 x 4 each), and what she carries she pumps. **In the bow,** a small pod under the heat shield: the sensor bay and the nose gear. **The spine** is one passage wide and fifteen long, a radiator laid down the length of its back. **Aft, the house** on two decks, the way a tanker carries it: above, the bridge looking forward over the casks, between the head and the medbay, a cross passage with the ladder, then the cabin, the mess, and the quarters (two bunks); below, the pump room where the spine comes in (two `pump`s), the workshop to port and the suits and the airlock to starboard, then the plant and the engine room. Lift engines at the bow and the house's shoulders, wings on the house's flanks, her own fuel in two small tanks at the stern, one great bell. 25 x 31, five berths, 144 squares of cask for 120 t of liquid.

```
upper (frame x from 5):
 2      s   a
 3        b
 4
 5       rrr
 6       rrr
 7       rrr
 8       rrr
 9       rrr
10       rrr
11       rrr
12       rrr
13       rrr
14       rrr
15       rrr
16       rrr
17       rrr
18       rrr
19       rrr
20 ###############
21 #WW.#.PPP.#mMM#
22 #...#EP.P.#...#
23 ##+####+####+##
24 #......H......#
25 ##+####+####+##
26 #d.l#CC.SS#l.l#
27 #...#.....#N.N#
28 #BB.#F.TT.#N.N#
29 ###############
lower (frame x from 0):
 0          hhhhhhh
 1         t#######t
 2       LL%#.IGI.#%LL
 3       LL #.....# LL
 4          ###+###
 5      nnnnnn#.#nnnnnn
 6      nnnnnn#.#nnnnnn
 7      nnnnnn#.#nnnnnn
 8      nnnnnn#.#nnnnnn
 9            #.#
10      nnnnnn#.#nnnnnn
11      nnnnnn#.#nnnnnn
12      nnnnnn#.#nnnnnn
13      nnnnnn#.#nnnnnn
14            #.#
15      nnnnnn#.#nnnnnn
16      nnnnnn#.#nnnnnn
17      nnnnnn#.#nnnnnn
18      nnnnnn#.#nnnnnn
19            #.#
20    LL#######+#######LL
21    LL#wwRR#q.q#UU#K#LL
22      #....+...+..+.Ojj
23     v#k.R.#...#..#.#v
24    vv#######H#######vv
25   vvv#YYY.#G..G..QQ#vvv
26 tvvvv#....+........#vvvvt
27  eeee#....#DDD..XXX#eeee
28    ff#VVAA#DDD..XXX#ff
29    ff######DDD######ff
30            uuu
```

Provisional numbers (`CLASSES.tun`): hold 120 t (liquids only, when she is in play), 5 berths, speed 0.7, fuel 16 a day, tank 400, stores 200, upkeep 1.1, price 170,000; racks 8, medical 8.

New with her: two fixture kinds, `cargoTank` (outside; the casks) and `pump` (inside; the cargo pumps), both of the cargo gear.

## The Mule (v1, 2026-12-06; not yet approved)

The fourth of the seven (SPEC 8.9.1): a tug and yard tender. Drawn by hand in `src/content/ships/mule.ts`; see her at `http://localhost:5173/builder.html?ship=mule` (dev server).

Feel: a yoke, wider than she is long. **The hull in the middle and a drive out on an arm either side,** so that what she tows rides astern between the two flames. In the hull, bow to stern: the bridge, with the airlock opening off it to port and the sensors in a nook to starboard; the cabin and the quarters either side of a passage; the galley and the head; the engine room right across her, the reactor in it, with a crawlway out along each arm to a nacelle that is all drive; then a little hold with the belly hatch and the towing winch (`winch`), and the tow hitch (`towHitch`) on the stern. Lift engines on the hull's flanks and the nacelles' noses; her fuel in the crook of each arm ahead of it and a stub of wing behind; a radiator either side of the hitch (they were down the nacelles' outer sides, where they and the aft thrusters walled off the only way aft for a suited hand: §156). One deck, 27 x 21, four berths (the cabin's bed, a single bunk, a double), 12 bays of cargo floor for 8 t.

```
main (frame x from 0):
 0         hhhhhhhhhhh
 1        t###########t
 2         #U#.PPP.#I#s
 3       jjOK+EP.P.+.#
 4         #####+#####a
 5        b#BBd#.#N.N#
 6       LL#l..+.+.lN#LL
 7   LL  LL#####.#####LL  LL
 8   LL    #SSp#.#mWW#    LL
 9  #####ff#T..+.+...#ff#####
10  #GGV#ff#####+#####ff#AGG#
11  #...####QQ....YYY####...#
12  #...+..+.........+..+...#
13  #DDD####XXX.....R####DDD#
14  #DDD#vv#XXX...kww#vv#DDD#
15  #DDD#vv#####+#####vv#DDD#
16   uuu ee#..zz.....#ee uuu
17         #...xxx...#
18        t###########t
19          rr yyy rr
20             y y
```

Provisional numbers (`CLASSES.mule`): hold 8 t, 4 berths, speed 1.0, fuel 12 a day, tank 140, stores 140, upkeep 1.0, price 110,000; racks 6, medical 6.

New with her: two fixture kinds, `winch` (inside) and `towHitch` (outside), both of the cargo gear. No cot, no crane, and no side hatches, as the Whippet has none.

## The Cutter (v1, 2026-12-06; not yet approved)

The fifth of the seven (SPEC 8.9.1): the patrol hull, the one that chases her (SPEC 10.7). Drawn by hand in `src/content/ships/cutter.ts`; see her at `http://localhost:5173/builder.html?ship=cutter` (dev server).

Feel: an arrowhead, and the hull itself is the wedge: four steps, each wider than the last, one passage down her middle from the bridge to the engines. **At the point,** the bridge, three seats wide. **Second step:** the captain's cabin to port, the brig (a room kind of its own) and the head to starboard. **Third step:** the boarding lock, two wide and the length of the step, the ready room beside it with the suits, the collar to port; the mess and the medbay to starboard. **Fourth step:** the quarters to port (three bunks) and a small hold to starboard, for what she takes off other ships. **Across the stern,** the engine room: two drives and the reactor between them. Lift engines on the second step's shoulders and at the quarters, a radiator under each forward one, her fuel on the third step's flanks. One deck, 25 x 26, eight berths (the cabin's bed, six in the quarters, the brig's bunk), 10 bays of cargo floor for 10 t.

```
main (frame x from 0):
 0           hhhhh
 1          t#####t
 2           #PPP#
 3           #P.P#
 4          s#E.I#a
 5         ####+####
 6         #Bd#.#NN#
 7       LL#B.#.+..#LL
 8       LL#..+.####LL
 9       rr#l.#.+.W#rr
10       ######+######
11      b#..#U#.#CCSS#
12       #K.#.#.+....#
13     jjO..+.+.#F.TT#ff
14     ff#..#.#.######ff
15     ff#..#U#.+.mMM#ff
16     ########+########
17     #NNNNNN#.#.....J#
18     #......+.+......O
19    v#l.l.l.#.#.....i#v
20   vv########+########vv
21   LL#...............#LL
22   LL#GDDD.QXXXY.DDDG#LL
23  eee#GDDDVQXXXYRDDDG#eee
24    t##DDD#######DDD##t
25       uuu       uuu
```

Provisional numbers (`CLASSES.cutter`): hold 10 t, 8 berths, speed 1.6, fuel 14 a day, tank 200, stores 240, upkeep 1.3, price 180,000; racks 6, medical 10.

No hardpoints on her plan: a cutter's guns are not drawn until the Mastiff brings the mounts (item 9), and a surplus hull's are stripped.

## The Mastiff (v1, 2026-12-06; not yet approved)

The sixth of the seven (SPEC 8.9.1): a gunboat for blockades and convoys (SPEC 6.9.8). Drawn in `src/content/ships/mastiff.ts` (her shell worked out by a script: an outline in bands, and the inside two squares in from it all round); see her at `http://localhost:5173/builder.html?ship=mastiff` (dev server).

Feel: a lozenge, widest amidships, and **armoured: her hull is two bulkheads thick all round**, and thicker at the corners, so there is less room inside her than her size promises. **Above, the citadel:** the bridge across the front (a helm and two consoles), then the captain's cabin and the mess to port and the quarters and the medbay to starboard of one passage, with a small berth and the head aft. **Below:** the sensor bay in the bow, the magazine behind it (a room kind of its own; lockers), then a small hold under a belly hatch and the plant to port, and the suits, the airlock (the collar in a notch cut in her armour), and the workshop to starboard; the engine room in the stern, the reactor in it, narrowing to one drive in her tail. **Four hardpoints with nothing on them** (`hardpoint`, a fixture of no part): one on the foredeck, one on the afterdeck, one on each beam. Lift engines in the four corners her steps leave, wings and her fuel on the quarters, radiators on the afterdeck. 25 x 28, twelve berths (the cabin's bed, eight in the quarters, three aft), 10 bays of cargo floor for 15 t.

```
upper (frame x from 0):
 1            ooo
 2          s ooo a
 3            ooo
 4          b
 5       #############
 6       #############
 7       ##...PPP.P.##
 8       ##E..P.P.P.##
 9     ########+########
10     ####d..#.#NNl####
11     ##BB...#.#...NN##
12     ##l....+.+.....##
13     ########H#.....##
14     ##CC.SS#.#NN.NN##
15     ##.....+.########
16     ##.....#.+...MM##
17     ##F.TTT#.#m....##
18     ########+########
19     ####NN.#.#.WW####
20       ##...+.+...##
21       ##N.l#.#...##
22       #############
23       #############
24         rr ooo rr
25         rr ooo rr
26         rr ooo rr
lower (frame x from 0):
 0         hhhhhhhhh
 1        t#########t
 2         #########
 3         ##.IGI.##
 4         ##.....##
 5       ######+######
 6       ####l...l####
 7     LL##.........##LL
 8     LL##l.......l##LL
 9     ########+########
10     ####...#.#UUU####
11     ##GG...#.+...#.##
12     ##.....+.#...+KOjj
13     ##.zz..#H########
14   oo##izz..#.#ww.RR##oo
15   oo########.+.....##oo
16   oo##YYY..+.#.....##oo
17     ##V...A#.#R...k##
18     ########+########
19     ####........Q####
20     LL##XXX.....Q##LL
21     LL##XXX....GG##LL
22     vv####.....####vv
23     vv####.....####vv
24     eeff##.DDD.##ffee
25       ff##.DDD.##ff
26       ff###DDD###ff
27          t uuu t
```

Provisional numbers (`CLASSES.mastiff`): hold 15 t, 12 berths, speed 1.1, fuel 20 a day, tank 360, stores 360, upkeep 1.6, price 260,000; racks 12, medical 14.

## The Palfrey (v1, 2026-12-06; not yet approved)

The last of the seven (SPEC 8.9.1): a government's dispatch boat and official yacht. Drawn in `src/content/ships/palfrey.ts`; see her at `http://localhost:5173/builder.html?ship=palfrey` (dev server).

Feel: a teardrop, the only hull widest at the bow: a round nose, her full width at the shoulders just behind it, then narrowing in steps to one large bell. **The bow and its view are the passenger's:** the stateroom fills the nose (a bed for two, lockers, a table, a shelf), and the bridge is behind it at the port shoulder with no bow to look out of. Across the passage from the bridge, the captain's cabin (smaller than the stateroom) and **the mail room**, one row deep, three lockers: the government's own mail. Then the mess to port and the quarters to starboard (a double bunk and a single); then the head and the medbay to port, the suit room and the airlock to starboard (the collar there); then the hold across her, the passage running through it, a hatch to port and the racks; then the engine room, one drive on the centreline, the reactor beside it. Lift engines on the shoulders and beside the engine room, a radiator under each shoulder, fuel on the flanks (the port tank forward of the hatch, the starboard tank aft of the collar), small fins at the stern. 21 x 29, six berths (the cabin's bed, two in the stateroom, three in the quarters), 14 bays of cargo floor for 12 t.

```
main (frame x from 0):
 0        hhhhhhh
 1       t#######t
 2     s###lNNNl###a
 3    b##.........##
 4    ##p......TT..##
 5    #######+#######
 6  LL#.PP.P#.+.d.BB#LL
 7  LL#.P..P#.#....l#LL
 8    #.....+.#######
 9    #E.II.#.+..lll#
10    #######+#######
11    r#CCSS#.#llNN#r
12    r#....+.+....#r
13    r#F.TT#.#l..N#r
14     ######+######
15    ff#W..+.#U#K#
16    ff#####.+.+.Ojj
17    ff#MMm+.#U#.#
18    ff#####+#####ff
19      #J.......R#ff
20      O.........#ff
21      #i........#ff
22     t#####+#####t
23     LL#G.....G#LL
24     LL#..DDD.Q#LL
25     vv#XXDDD.Y#vv
26   vvvv#XXDDD.V#vvvv
27   eeee#########eeee
28         uuuuu
```

Provisional numbers (`CLASSES.palfrey`): hold 12 t, 6 berths, speed 1.5, fuel 11 a day, tank 180, stores 200, upkeep 1.1, price 150,000; racks 5, medical 8.
