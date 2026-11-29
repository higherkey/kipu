# Branch Notes for feat/cat-games

## 1. Discoveries & Deviations

- Brings back Paw Pantry (cat match-3, from the closed PR #46) and adds two new cat games to the Lab: Yarn Pop (bubble-pop) and Patch Pals (stacked tile trios). All three are original: their own cats, art drawn in code, names, levels and synth sounds, in the khipu cloth-and-cord look.
- Paw Pantry now plays sounds through the shared AudioController, so the sound toggle mutes it.
- Yarn Pop draws on its own canvas inside the game section; the shared game canvas stays hidden, as in Cat Quarters and Paw Pantry.

## 2. Blockers & Risks (4a)

- Physical-device playtesting is pending.

## 3. Quick Wins (4b)

- Every level of Yarn Pop and Patch Pals is checked in tests by a bot that clears it. Patch Pals reshuffles a deal until a careful player can clear it, so no level is a dead end.
- Yarn Pop gives each colour its own winding pattern, and Patch Pals gives each kind its own motif, so neither relies on colour alone.

## 4. Deferred Items (4c)

- None.
