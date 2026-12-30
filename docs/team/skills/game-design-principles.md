---
name: game-design-principles
description: >
  Retention and engagement structure for a game: risk/reward shaping, combo and timing systems,
  meaningful choice, telegraphing, near-miss progress display, instant retry, comeback paths.
  Use when designing or reviewing a game's loop, progression, rewards or difficulty structure —
  the "keeps the player playing" layer. Not for moment-to-moment feel (use `game-feel`) or
  playtest verification (use `game-feel-qa`).
---

# Game design principles (structure and retention)

`game-feel` covers how an action feels in the moment. This skill covers the structure around
it: why the player starts another round, takes the risky option, or comes back tomorrow.
Source: a 20-principle catalogue (Aia, "Game Mechanics That Make Games Fun"), distilled and
regrouped. Apply selectively — see Selection rules.

## The principles

### Risk and reward
- **Risk and Reward** — Give a safe option and a dangerous option; make the dangerous one pay
  more. Players scare themselves, and they enjoy it.
- **Press Your Luck** — Let the player bank what they earned or push for more and risk losing
  it all. One good gamble is worth three small wins.

### Momentum
- **Combo Meter** — A visible meter that fills while the player keeps performing and drains
  when they stop. Reward continuity, not single hits.
- **Perfect Timing** — Reward acting on the beat. Start with a wide timing window and narrow
  it as the player improves.
- **Power Spike** — A temporary boost that makes the player feel strong. End it before it
  gets boring.
- **Tension and Release** — Build tension deliberately, then release it satisfyingly. The
  release is what brings the player back.

### Choice and discovery
- **Pick One of Three** — Make the choice real: two strong options and one wild one. The
  player owns the strategy that follows from the pick.
- **Synergy** — Two simple systems the player can combine, with a reason to combine them.
  Let the player discover the combination, and let it be what wins.
- **Hard Counters** — Enemies that are strong and weak in different ways. Bringing the wrong
  tool teaches; bringing the right one makes the fight easy.
- **One Resource, Two Uses** — One resource that does two things. What to spend it on is a
  decision, and the decision must matter.
- **Hidden Shortcut** — Hide a shortcut. It should feel like a secret and reward exploring.
- **Tools That Open the World** — Give a tool that opens new areas. The world feels bigger
  than it is.

### Fairness and pressure
- **Telegraph, Then Attack** — Show the attack before it lands. Give a real chance to dodge,
  hit hard when they don't react, and keep the telegraph unmistakable.
- **Closing Space** — Shrink the arena. Forced confrontation raises tension on its own.

### One more try
- **So Close** — Show progress and put the reward just out of reach ("94%"). Near-miss
  display drives the retry.
- **Instant Retry** — Let the player retry immediately. No waiting, a big retry affordance,
  and a loop short enough that retrying is the default.
- **The Comeback** — Give a losing player a real path back, and make the recovery feel
  earned, not gifted.
- **Surprise Reward** — Occasionally give something the player did not expect, while they
  are playing — not on a schedule they can farm.
- **Race Your Ghost** — Let the player race their own best. Show the ghost; self-improvement
  is the opponent.

### Meta
- **The Last One Is Yours** — Pick one principle and make it the game's identity. A game
  built around one principle, fully committed, beats a game that samples all twenty.

## Selection rules

1. **Pick 2–4 per game**, matched to its core loop. A round-based game leans on Instant
   Retry, So Close and The Comeback; a collection/progression game leans on Pick One of
   Three, Synergy and Tools That Open the World. Sampling everything produces mush.
2. **Check the pair, not just the parts.** Principles interact: Press Your Luck without a
   visible banked total reads as theft; Combo Meter without decay pressure reads as a
   progress bar. When two chosen principles touch the same resource or meter, design the
   interaction explicitly.
3. **Frustration and dependence are the failure modes.** The catalogue's own caveat: combine
   progression, rewards, challenge and discovery without turning the experience into a
   source of frustration or dependence. If a principle only works by hiding information the
   player needs (odds, costs, what was lost), it is out.
4. **Structure before tuning.** If retries are low, check Instant Retry and So Close before
   touching difficulty numbers. If sessions are short, check Tension and Release and Power
   Spike placement before adding content.

## Handoff

- Design decisions made with this skill are recorded as: principle name, where it applies,
  and what the player sees. "Added engagement mechanics" is not a record.
- Verify with `game-feel-qa` in a real playtest: first-10-seconds, retry behaviour, and
  whether the near-miss/comeback moments actually occur in play.
