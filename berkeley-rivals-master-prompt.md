# Berkeley: Forsaken Hour — Master prompt

Build a playable, single-player time-loop action RPG for a student gameathon. Set it on a compact, dreamlike UC Berkeley campus. Give the player a mascot avatar, three minutes on the clock, and a rival student who remembers the route they took last time. The pleasure of playing should come from knowing campus a little better each loop and realizing that the rival learned something, too.

Use the following rules as the prototype specification. Treat timings, prices, and character names as tunable defaults. Use the team's existing engine and assets where available.

## The promise to the player

**Escape with the most tokens you can.** Find campus keys, open their matching chests, recover the Return Key, and carry it to the Campanile. The Return Key opens the way back to reality. Rank successful escapes by the tokens still in the player's wallet. Armor might save a run, but buying it means escaping with fewer tokens. An unfinished run can show its earnings and progress. Only an escape earns a final score.

## Opening at Sproul Hall

Start at the steps of Sproul Hall in the real world. Character selection happens here. Offer an Oski-style golden bear student mascot and at least one alternate look, such as a bear in a blue study hoodie. Show the chosen avatar in motion before selection. Give every look the same starting speed, health, and abilities so players can pick their favorite.

At 2:14 a.m., a loose page from a Doe Library notebook blows up the steps. Its last line reads, “If you get back first, hold the door.” The student beside you recognizes their handwriting. A blue doorway opens across the steps. They grab the page and disappear through it. Give the player control and let them follow. Through the doorway, Sproul looks almost the same, except the Campanile clock runs too fast and paper figures are hanging club flyers upside down.

Start the first countdown when the player can move on the other side. Every later loop starts on these same Sproul steps, with the chosen avatar. Play the opening scene once. From spawn, frame the Campanile above the rooftops, put the shop table within sight, and leave the first clue close enough to discover in seconds.

## The loop clock

- Each loop lasts 180 seconds of active play, from 2:14 to 2:17. A minute hand, a numeric timer, and three increasingly urgent bell cues communicate the deadline. Pause the clock in the pause menu. Keep it running during tasks, shopping, and combat.
- At zero, the campus folds along the creases of a paper map. Return the player to Sproul, refill their health, and begin a fresh three minutes. A knockout or a deliberate “Close notebook and restart loop” action also starts a fresh loop.
- The notebook shows the current objective and preserves discoveries. Make deliberate restart available after the first discovery so judges can see the rival adapt within a minute.
- Once the player crosses the final portal, freeze the clock and record victory exactly once. If the player enters on the same simulation tick as the last bell, award the escape.

## A campus small enough to learn

Compress the walk between landmarks. Use a recognizable silhouette, a distinct sound, and an ordinary student activity to identify each area. Give every required destination two approaches. Aim for a practiced player to reach the Campanile from any chest in under 35 seconds on an unobstructed route.

| Landmark | What the player does here | Decision under pressure |
|---|---|---|
| Sproul Hall and Plaza | Start each loop, visit the student-store table, pick up a club-flyer clue. | Buy protection now or keep the tokens for the final score. |
| Doe Library | Match a call number to a shelf, find a brass key, and locate the archive chest at the circulation desk. | Use the quiet stacks or the faster aisle watched by a paper monitor. |
| Memorial Glade | Follow a lost-and-found sketch to a key and cross the lawn to its equipment chest. | Cut through the hedge gap or take the covered path while the rival guards the gap. |
| Seal crossing | Cross the game’s glowing campus seal on the short route between the plaza and tower. Leave a visible walk-around. | Take the shortcut and reveal your position, or spend the extra seconds staying hidden. |
| Campanile | Ring the bell to lift the seal curse. Fit the Return Key into a separate keyhole to open the final portal. | Head straight home or make one last detour for tokens before the bells ring. |

## Keys, chests, and the Return Key

Use three distinct campus keys. Stamp the same icon on each key, its chest, and its notebook entry. Put them in authored locations players can learn across loops. The rival can delay access to a key or chest. Every objective must remain reachable.

| Key | How to find it | Matching chest |
|---|---|---|
| Flyer key | Inspect the club flyer at Sproul with the looping 2:14 meeting time. The key is clipped behind it. | Club supply box across the plaza. Give the player a clear sightline from flyer to box. |
| Archive key | Read the notebook call number and pull the matching book in Doe. | Archive chest at the circulation desk. |
| Glade key | Match the lost-and-found sketch to the crooked bench beside the hedge. Look underneath. | Equipment chest on the far side of Memorial Glade. |

Opening a chest consumes its key, awards 15 tokens, and marks one of three notebook stamps. The **third distinct chest** also reveals the **Return Key**, regardless of chest order. Let the player see and pick up the glowing key. If the loop ends before pickup, keep the Return Key waiting in that chest. Once picked up, it travels with the player until used. Show “Return Key found — take it to the Campanile” and a tower icon. A player may still finish optional tasks before leaving.

## Three doors with different jobs

1. **The blue doorway at Sproul** pulls the player from reality into the loop campus. After the opening, trying the same spot from inside reveals a blank outline and a notebook clue pointing toward the tower.
2. **A pair of violet shortcut portals** connects the Doe stacks and a sheltered landing near the Glade. Discover and activate a bookmark at each end to link them for the rest of the run. Travel works in both directions and takes two seconds. Require a fresh interaction after arrival to prevent bouncing between entrances. Using the pair counts as a route choice the rival can remember. A rival who predicts the exit can station a monitor nearby. The player can see its silhouette through the portal before committing.
3. **The gold portal at the Campanile** is the only way home. The keyhole shows three empty stamp shapes early in the run. With the Return Key, interacting seats the key and opens a doorway showing daylight on the Sproul steps. Stepping through ends the run. If the timer expires after insertion but before crossing, close the portal on reset and put the key back in the player's inventory. The bell pull and keyhole have distinct prompts, so a player who only wants to lift the curse can do so.

## Rival logic

The rival is the other student from Sproul. They believe the doorway home has room for one. Give them a recognizable backpack, a place in the world, and short radio lines that reveal what they have noticed. Their job is to delay the player, dispatch paper troops, and defend the next likely objective. Make their decisions legible enough that the player can deliberately fool them.

- **Observe.** Record the ordered route markers the player crosses during the loop, including hedge gap, covered path, library aisle, seal crossing, and violet portal exit. Keep the previous loop's trail on reset. For the demo, replay that marker sequence to predict one interception. No machine learning is needed.
- **Prepare.** On the next loop, choose the first distinctive shortcut on that trail that still leads toward an unfinished objective. Block the shortcut with a rolling flyer board or place a guard at its exit. Use one prepared countermeasure per loop. If the route is new or all its objectives are done, patrol instead. Give advance evidence, such as the squeak of a board being wheeled across the aisle and “You used this door last time.”
- **Investigate.** A seal ping or a troop sighting gives the rival a last-known position. Send available troops there. A newer ping overrides an older destination. Troops that arrive to find an empty path search briefly, then return to patrol. The rival can follow the player's current movement while they have line of sight.
- **Contest.** When the player reaches a guarded chest or tower approach, the rival can challenge them in person. A successful dodge, diversion, or short stun buys time to interact. Keep a second approach open. Defeating the rival in combat earns breathing room rather than ending the game.
- **Play fair.** Cap active troops at two for the demo. Telegraph a dispatch with rustling paper and visible footsteps from a nearby spawn point. Route troops through the world. Give the player a moment to react.

## Signature trap — the 4.0 Curse

The seal turns a Berkeley student superstition into a tactical choice. Show footprints curving around its rim. On first contact, flash the seal gold, strike a soft bell, and write “4.0 Curse — rival alerted. Ring the Campanile bell to clear it.” Immediately send troops toward that contact point. While cursed, broadcast the player's position to the rival every five seconds. Play a soft bell and pulse a seal icon each time a location goes out. Stepping on the seal twice keeps one active tracking effect.

At the Campanile, use **Ring bell** to clear the curse and issue one last ping at the tower. Troops already en route finish investigating that spot. Now the player can slip away down a side path. The full loop reset also clears the curse. Walking over the seal again can reactivate it. Ringing the bell is available from the first loop and works independently of all keys.

Design for this player story: “The rival was camping the archive chest. I stepped on the seal, led the paper monitors to the tower, rang the bell, then took the covered path back to an empty circulation desk.”

## Tokens, mini-tasks, and equipment

Use one currency called **tokens**. Start with zero. Award tokens once per distinct chest or completed task per run. Keep the reward flag across loop resets so waiting out the clock cannot generate unlimited score. Let players repeat a task for practice without a second payout. Show payment, price, and remaining wallet at the moment of each transaction.

| Optional task | Player action | Reward |
|---|---|---|
| Sproul flyer shift | Pin three club flyers to the boards marked with their matching symbols. | 6 tokens |
| Doe returns cart | Shelve three books in call-number order. | 10 tokens |
| Glade study group | Use clues on two dropped notebooks to return each to the correct paper student. | 8 tokens |

### Eight campus mini-games

Scatter these activities along routes a student already has a reason to take. Display the request, potential payout, and a single interaction prompt before the player commits. Keep the loop clock and bell cues visible. The player can leave any activity immediately. Give each mistake quick, specific feedback and let the player try again while time remains. Treat the times below as playtest targets for the interaction itself; the boba estimate includes the delivery route.

For fixed payouts, mark a task claimed and credit the wallet together on success. For boba and printing, give each of four cups or pages its own reward flag. A player can earn the remaining tokens on a later attempt. Show progress such as **2 of 4 paid** in the notebook. Reset unfinished attempts with the loop and keep all earned tokens and paid flags. Keep the three existing campus errands above as additional activities.

#### 1. “Are You on the Email List?” — Sproul Plaza · 5 tokens · 5–8 seconds

Just downhill from the spawn steps, three club reps hold flyers into the walkway. A friend texts, *“Can you grab the one with free pizza? I skipped dinner.”* Give each flyer a readable headline and illustration. One advertises a pizza fundraiser at $3 a slice, one advertises a film screening, and one promises free pizza at club introductions. The distinction is visible while moving; slowing down brings the nearest flyer into reading distance.

Let the player grab a flyer with one tap. The correct choice earns five tokens and a text back: *“Dinner secured.”* A wrong choice gets a specific reply such as *“Three bucks a slice? Look at the next table.”* Keep the reps in the same order across loops so players can learn the route. Give these reps loose paper handouts; the separate Sproul key clue stays clipped to the meeting notice, and the original flyer-posting errand uses the bulletin boards.

#### 2. Save Me a Seat — Doe Library · 7 tokens · 8–12 seconds

At the reading-room door, a friend texts, *“Need two seats together. My laptop’s at 3%.”* Stage four small tables within one camera view. One has two free chairs and no outlet. Another has an outlet but someone’s backpack occupies the second chair. A third has a free seat on each side of the aisle. The window table has adjacent empty chairs and a visible plug. Let the player move between tables and press **Save seats** to set down their notebook.

A wrong choice reveals the missed detail: a student retrieves their backpack, or the friend holds up a charging cable that cannot reach. At the right table, the friend sits and the laptop lights up. Award seven tokens. If the rival observed an earlier attempt at the window table and uses their one prepared countermeasure here, put their recognizable backpack on its chair next loop. Show the friend unplugging a lamp at a different table with two empty chairs, revealing a second usable outlet. The revised puzzle must still have a visible solution. A previously paid interaction remains available for practice.

#### 3. One Failing Test — CS 61A Office Hours · 8 tokens · 8–15 seconds

Place a paper student and a laptop at a folding office-hours table on the way to Wheeler. On screen a little bear climbs twice, stops one step below a flag, and waves. The sticky note says *“Expected: reach step 3. Actual: step 2.”* Offer three large edit cards with a written instruction and a matching illustration: **Take 3 steps**, **Take bigger steps**, and **Start facing left**. Each stair is one move; oversized moves send the bear past the marked landing.

Selecting a card immediately replays the short animation from the bottom. A wrong fix shows where the bear landed, then returns control for another edit. The correct fix places it on the flag, turns the failing check into a check mark, and pays eight tokens. Let players infer the answer by watching even if they have never written code. Use the same test on later loops so recognizing the bug saves real time.

#### 4. The Group Project Photo — Memorial Glade · 6 tokens · 6–10 seconds

A student hands over their phone: *“All three of us and the Campanile, please. The slide deck is due.”* Frame three classmates on the lawn. One leans sideways to fix their backpack, one steps forward and briefly hides a friend, and the third keeps pointing toward the tower. Give the camera a wide enough frame to capture everyone from one marked spot.

The player aims and presses **Take photo**. Show a small outlined box around each visible face and one around the tower clock. Accept a shot when all four boxes are inside the frame and the faces are unobstructed. Allow at least a full second of overlap every few seconds. Blinking adds personality and still counts. A missed shot produces a thumbnail caption like *“Maya’s behind the backpack”* and allows an immediate retake. A keeper appears on the group’s title slide and pays six tokens.

#### 5. Boba for the Study Group — Sproul to Doe · up to 8 tokens · 12–20 seconds

Pick up a carrier of four labeled cups at the Sproul stand. Show each lid with a fill indicator and the Doe handoff marker before the player chooses a route. Walking around corners keeps the carrier level. Sprinting through a sharp turn tips it outward. Let the player lean left or right to center a simple balance indicator. A sustained tilt past the marked edge spills one cup; briefly steady the carrier before another can spill. Straight-line sprinting is safe.

Offer the short seal crossing and a wider walk-around. Hitting the seal applies the usual curse immediately, even with both hands full. Let the player put down the carrier to fight and pick it back up during the same loop. At Doe, pay two tokens per intact, previously unpaid cup. If two survive, pay four now; the stand offers the two outstanding labels on a retry. A reset returns undelivered cups to the stand. This gives a player carrying the Return Key a real choice about taking a delivery while the clock is running.

#### 6. Which Room Is the Midterm In? — Wheeler Hall · 5 tokens · 5–8 seconds

A friend runs up holding a student ID that reads **Ari Patel**. Beside three hallway doors, post a fictional exam notice with surname ranges **A–H / Room 10**, **I–P / Room 20**, and **Q–Z / Room 30**. Keep the ID, notice, and door numbers visible together. The player reads the surname and taps a door to point Ari toward the exam.

The correct choice is Room 20. Ari checks in and sends five tokens. Point at Room 10 and Ari says *“They sort by last name. Ari’s my first name!”* before returning to the sign. Use the same assignment across a run so a player hearing the final bell can make a quick, informed detour. Build the hall as a shallow alcove on the route to the tower; one sign and three visible doorways are enough.

#### 7. Find My Earbud — Memorial Glade · 7 tokens · 8–15 seconds

A student kneels in the grass with one earbud case open. Their phone starts a finder ping when the player agrees to help. Place the missing bud at one authored spot among three recognizable search areas: the picnic blanket, the crooked bench, or the bike rack. Choose the spot once per run. Preserve it between loops so the player can come back with a hunch.

Translate distance into three distinct feedback bands. Far away, the phone gives a slow chirp and a single flashing arc. Nearby, the pulse quickens and a second arc appears. Within reach, all three arcs light and **Search grass** becomes **Pick up earbud**. A player with audio muted should be able to find it. Returning it to the nearby owner earns seven tokens. If the loop ends after pickup and before handoff, restore it to its original hiding place. Use a different interaction icon from the Glade key under the bench.

#### 8. Last Page at the Printer — Doe Library · up to 8 tokens · 8–12 seconds

At the print station, a student is late to section and needs four essay pages. The printer ejects one sheet at a time onto a moving tray. Each essay sheet has a page number and a distinctive paragraph layout; interleaved club flyers have a large illustration and headline. Keep each sheet readable for a moment before it slides into the return bin. The player taps **Catch page** or lets the sheet pass.

Pay two tokens immediately for each distinct essay page caught. A flyer sticks to the player’s paw for a beat and costs time. Missed pages go back into the next print batch. Keep the run’s page checklist visible, for example **1 ✓ · 2 ✓ · 3 open · 4 open**. A player hearing footsteps can walk away with four tokens already earned. On return, reprint outstanding pages alongside the distractors until all four are collected. Never charge tokens for a mistake.

### Prototype order and scoring

Build the flyer pickup, seat hunt, and boba delivery first. They test reading on the move, observing a room, and handling an object under pursuit. Then add the remaining five detailed activities. The full prompt includes eleven optional activities counting the original three errands. The eight additions pay up to **54 tokens**, the original errands pay **24**, and the three chests pay **45**. A full-content run therefore offers **123 tokens** before purchases. Only include enabled activities when displaying an attainable prototype maximum.

Put a student-store table at Sproul. Offer a **padded mascot jacket** for 8 tokens that reduces incoming damage from one heart to half a heart. Offer an **oversized foam rally paw** for 12 tokens that extends the starter swipe and briefly stuns the first enemy hit. Preview the effect and the resulting wallet before purchase. Equipment persists across loops. Prevent duplicate purchases. All routes must be beatable with the starter kit.

Start with three hearts, sprint, dodge, and a short mascot swipe. Use readable windups and a brief recovery window after a hit. Paper monitors stamp **LATE** on impact and briefly slow the player. A dodge through a lamplight sweep or a well-timed foam-paw stun creates an opening. Keep knockouts quick to recover from. Reward campus activities and exploration, so endlessly fighting reinforcements never becomes the best scoring strategy.

## What survives a reset

| Preserve for this run | Restore or clear each loop |
|---|---|
| Avatar, wallet, purchased gear, notebook clues, collected keys, opened chests, claimed task and individual cup/page rewards, linked shortcut portals, Return Key progress, previous route memory | Player at Sproul with full health, 180-second clock, curse and pending pings cleared, fresh patrol positions, interrupted mini-task progress cleared, tower portal closed, a new rival countermeasure selected |

Starting **a new run** clears both columns, including the rival's memory. Restarting **a loop** uses the table above. Label these actions separately.

## What a short playtest should feel like

On loop one, a player takes the flyer key, opens the club box, and earns 15 tokens. They buy the jacket for 8, leaving 7. They discover the hedge shortcut on the way to Doe and deliberately close their notebook. On loop two, they see the rival wheeling a board into that exact gap. They take the covered path, recover the other keys, and collect the Return Key from whichever chest they open last. With 20 seconds left at the tower, they can escape immediately or gamble on one more student errand. The results screen shows tokens earned, tokens spent, final wallet, and loops used.

## Gameathon build order and acceptance checks

Build one complete playable route first: Sproul character selection → blue doorway → flyer key and chest → temporary Return Key → Campanile → gold portal → score. Then enable all three chests, replace the temporary key grant with the third-chest rule, and add rival memory, seal dispatch, the shop, mini-tasks, and the paired shortcut portals. Keep art and navigation compact enough to demonstrate the rivalry in the first minute.

Consider the prototype complete when these checks pass:

- A first-time player can identify their avatar, the clock, the first key clue, and the tower destination without spoken instructions.
- Repeating the hedge route on the second loop produces a visible rival response. Deliberately taking the other path beats the prediction.
- A seal contact produces immediate troop movement and five-second pings. After the tower bell, troops search the last ping while the player moves away unseen.
- Opening the chests in any order yields exactly three chest payouts and one Return Key. A reset during the final pickup or portal sequence cannot strand the player.
- A player can win without buying gear. Collecting all three chest rewards and all eleven task rewards yields 123 tokens before purchases; buying both upgrades leaves 103. The score screen agrees with the wallet.
- Catch two essay pages and deliver two cups, then reset. The eight earned tokens remain in the wallet; the remaining two pages and two cups can pay eight more in total. Repeat a paid interaction and verify the wallet stays fixed.
- Cross the seal with the boba carrier. Verify the immediate troop dispatch, the visible balance indicator, and the option to put the carrier down.
- Try the seat hunt when the rival has claimed the window table. Verify a second valid table can be identified from the room. With audio muted, verify the earbud can be found using phone pulses.
- Crossing the gold portal returns the selected mascot to daylight at Sproul and records a single victory. Hearing the last bell elsewhere returns the player to the loop.
