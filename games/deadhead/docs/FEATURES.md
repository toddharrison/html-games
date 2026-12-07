# Deadhead — Features

What is built, by system: an index. Rules: SPEC 19.3. Each entry (in the files below): tag line, what it does, key files, tuning, gotchas. Split from one file at M2 when it passed 300 lines; section numbers are kept, so `FEATURES §28` still means the bot.

## [The build log: each milestone's hand-off notes, goldens, and bot numbers as they were](features/00-build-log.md)
Moved out of TODO.md on 2026-12-06.

## [Foundations: the workspace, the guards, state, time, the deck, walking, tasks, the first flight, saves, goldens](features/01-foundations.md)
§1. Workspace, §2. Guards, §3. RNG and state, §4. Time, the step, and commands, §5. Deck plans and the Dray, §6. Drawing the deck and the screen, §7. Walking, §8. Tasks and stations, §9. The first flight, §10. Saves, §11. Golden replays

## [The sector, its tools, the run's start, the application, the chart, the camera, the builder](features/02-sector-and-ships.md)
§12. The sector's history, §13. The sector's tools and checks, §14. The run starts in the sector, §15. The application and the clerk, §16. The chart, the gazetteer, the logbook, §17. The camera, §18. The ship builder

## [Money, markets, courses, the planner, ports, jobs, the mortgage, history in play, events, the bot, the law](features/03-trade-and-law.md)
§19. Money, supplies, the hold, §20. Markets, §21. Courses and burns, §22. The planner and the lapse, §23. In port, §24. Jobs, §25. The mortgage, §26. History in play, §27. Events, §28. The bot, §29. The law and the back room

## [Crew](features/04-crew.md)
§30. Hands from the sector, the hall, the book, §31. Crew on the deck, §32. Watches, fatigue, skills, the repair check, §33. Pay, §34. Mood, loyalty, bonds, talks, the articles, §35. Crew events and banter, §36. Captain backgrounds; bot v3's numbers

## [The first job](features/05-first-job.md)
§37. The first job and the shipper's slip

## [The playtest kit](features/06-playtest-kit.md)
§38. Jump-to scenes, dev time controls, the dev panel and its cheats, Copy replay and `npm run replay`, the tour by section and `--changed`, the bot and sweep in parallel, fast test loops, §169. The tour's full pass after the ship trade

## [Upkeep (M3)](features/07-upkeep.md)
§39. State, tables, text, §40. Wear, ceilings, what a weak part does, §41. Faults and tells, §42. The four kinds of fixing, §43. Outside: EVA, the gantry, the belly, §44. Fire, vacuum, doors, harm, §45. Supplies running out; adrift (and `shortOfCash`), §46. Yards and spares, §47. The Whippet and the Bullock, §48. Her character, §49. Sound, §50. Bot v4, the trouble routine, scenes, the tour

## [New debt](features/08-debt.md)
§51. State, creditors, terms, §52. The application for an advance, §53. Bills, falling behind, paying by hand, §54. The creditor's jobs, §55. The form's Terms, the file, M3's fixes, §56. The bots, scenes, the tour

## [Law and trouble (M4a, M4b)](features/09-law-and-trouble.md)
§57. State and tables, §58. Authorities and charges that travel, §59. Papers, compartments, stowing, the cargo gear, §60. The inspection at a berth, §61. Impound and collectors, §62. Wounds and death, §63. Moments and the epitaph, §64. The bots, scenes, the tour, §65. M4b's state and tables, §66. Contacts and the scope, §67. The chase, running, alongside, §68. Text fights, §69. Gear, §70. Crew in hazards; sound, §71. M4a's flaws, fixed, §72. The bots, scenes, the tour (M4b)

## [A living sector (M5a, M5b)](features/10-living-sector.md)
§73. State and tables, §74. Contacts and trust, §75. Contacts' jobs, smuggling, bad ideas, §76. Salvage, §77. Rumours, §78. Stories, §79. Politics each month, §80. The almanac learns, §81. On screen, §82. The bots, scenes, the tour (M5a), §83. The full event set, §84. Open Sky, §85. The register of captains and its unlocks, §86. Starting again

## [The mail (M5+)](features/11-mail.md)
§87. State and tables, §88. Mail posted by the sector's ties, §89. The post office and carrying mail, §90. Mail contracts, §91. The mail carries the news, §92. Her own letters as mail, §93. Smuggling in the sacks, §94. Mail events, §95. Drawn, §96. The bots carry mail, §97. Scenes, the tour, close out

## [The sky (M5s)](features/12-sky.md)
§98. The stars, §99. Bodies by their star, §100. Between the systems, §101. The history reads the sky, §102. In transit, §103. The chart and the system map, §104. The course slip and the gazetteer, §105. Behind the ship, §106. Scenes, the tour, close out

## [The living lanes (M5L)](features/13-living-lanes.md)
§107. The fleet, §108. Seeing the fleet, §109. The mail and the news by hull, §110. Raiders and cutters, §111. War on the lanes, §112. Boom and bust, §113. Orbits, §114. Weather, §115. Measured, §116. The clerk by her name, §117. Way stations for the captain

## [The card table, the tests' speed, and her post on the desk](features/14-cards.md)
§118. The card table, §119. The tests' speed, and a route that depended on the day, §120. Gaming against the law, §121. Her post on the desk

## [The playtest of 2026-12-05](features/15-playtest-1205.md)
§122. A talk seen going on, and what was said after, §123. Opening up takes time, §124. Gear handed on, and the locker, §125. Gear sold back, §126. The first job's slip, §127. The chart looked at closer, §128. The ledger aboard, §129. A month in advance, §130. The bar: parties, drinks, an hour's talk, §131. The builder's plate, §133. The log's size, §134. The desk's books four to a row, §135. What lies behind her follows the camera, §136. The chart kept current, §137. The log scrolls back, §138. An event before any paper, §139. Coming in wakes the ship, §140. The hull the lender offers, and her price, §141. Papers drawn again only when they change, §142. The inspectors walk the cargo, §143. Standing room, §144. The watch stands down in port, §145. The worlds on the chart, §146. The clerk reads ahead, §147. A lender's lot, §148. The last year's record dated to the start, §149. The smuggler's loads fit, and a port's name clear of its star, §150. Pinned seeds, found again by a command, §151. Her own plan, and her numbers from it, §152. The Sumpter's plan, §153. The Hackney's plan, and a longer hull allowed, §154. The Tun's plan, casks and pumps, §155. The Mule's plan, a winch and a hitch, §156. The Cutter's plan, the brig, and every outside part within reach, §157. The Mastiff's plan, armour, a magazine, hardpoints, §158. The Palfrey's plan, the stateroom in the bow, §159. The commercial four in the history, the fleet, the lots, and the form, §160. Distress calls, §161. Government hulls, §167. The keeper in each class

## [The band](features/16-music.md)
§132. The band and its tunes

## [Refits and the ship trade](features/17-refits.md)
§162. A refit in the sim, §163. The drawing table, §164. The ship trade, §165. Selling up, and her drawing kept, §166. The bot in any hull she may own, and where its yard habits go, §168. The keeper at the board and the drawing table
