---
name: graphics-techniques
description: >
  Named rendering techniques that remove the "cheap" look from 3D web games: volumetric
  lighting, PBR materials, planar reflections, atmospheric perspective, cinematic depth of
  field. Use when a 3D scene (Three.js etc.) looks flat, plasticky or miniature, or when
  art-directing a 3D title. Instruct by technique name, never by vague words like "more
  realistic" or "higher quality". Not for 2D art direction or UI layout (see DESIGN.md).
---

# Graphics techniques (named, one at a time)

The failure this skill prevents: telling an implementer "make it look more realistic /
higher-end" and getting random changes. Professional rendering has names. Instruct by name,
implement one technique at a time, and verify each with a before/after screenshot and an
FPS check before keeping it. Source: Mike Yan's 5-term catalogue for AI-built Three.js
games, adapted to this user's titles and rules.

## Mandatory baseline (user-directed 2026-12-31)

Three things are NOT optional candidates — they are in by default for any 3D visual
work, because they move the look more than any single named technique below:

1. **Lighting design** — deliberate light sources (placement, direction, colour
   temperature), not default ambient wash.
2. **Screen-space shadows** — SSAO / contact shadows class techniques, so objects
   sit on the ground and in the scene instead of floating.
3. **Screen-space reflections (SSR)** — reflective materials (ice, water, vinyl,
   polished surfaces) must actually reflect; a flat matte colour on a reflective
   material is a defect, not a style.

Why this rule exists: in the SNOW LOADER craft-realism round (2026-12-30) no step
touched reflections at all — planar reflections sat in the candidate list for two
rounds and were skipped both times because the instruction never named them as
required; the implementer treated PBR roughness as sufficient and the frozen
surfaces came out flat. If a scene contains reflective materials and the
instruction does not name the reflection technique as mandatory, it will not
happen. The one-at-a-time workflow below still applies when adding these.

## The five techniques

### 1. Volumetric Lighting
Light with visible volume instead of flat illumination: god rays through canopy gaps or
windows, fading through mist as the light travels.
- Fixes: scenes that look evenly lit and staged, no sense of air.
- Prompt shape: 「体積光を入れる。樹冠（または窓）の隙間から光束が見え、薄霧の中で距離とともに消えていくように」
- Cost: medium–high. In Three.js usually an approximation (light-shaft planes, fog +
  spotlight cones, or a post shader). Budget it; do not stack with DOF on low-end targets
  without measuring.

### 2. PBR (Physically Based Rendering)
Materials react to light by physical properties: roughness, metalness, normal maps, plus
subtle scratches, wear and surface texture.
- Fixes: metal, stone and leather all looking like the same plastic — the single biggest
  "cheap" signal.
- Prompt shape: 「PBRマテリアルを使う。粗さ・金属度・法線マップを素材ごとに設定し、細かい傷や摩耗、表面の質感を足して、素材ごとに光の返りが違うように」
- This is the user's standing material rule in technical form: a material must read as
  itself (paper as paper, plush as plush) or the whole scene reads as cheap. Applies to
  stylised games exactly as much as to realistic ones — the target is material truth, not
  photorealism.

### 3. Planar Reflections
Real-time planar reflection on water (or polished floors): the world mirrored accurately,
distorted slightly by ripples.
- Fixes: water as a flat blue texture.
- Prompt shape: 「水面にリアルタイムの平面反射を入れる。周囲の建物・植生・空が正確に映り、波紋で自然に歪むように」
- Cost: renders the scene again mirrored. Use on the one hero surface, not everywhere.

### 4. Atmospheric Perspective
With distance, contrast and saturation fall and a soft blue-grey haze accumulates.
- Fixes: near and far equally crisp, so the world reads as a miniature model.
- Prompt shape: 「距離が増すにつれて対比と彩度を落とし、軽い青灰色の空気の霞を足して、奥行きとスケール感を出す」
- Cost: low (fog + grading). Usually the cheapest large win for outdoor scenes.

### 5. Cinematic Depth of Field
A wide-aperture camera look: focus locked on the subject (character's eyes), background
blurring naturally with distance from the focal plane.
- Fixes: everything-in-focus flatness in close-up and title/cover shots.
- Prompt shape: 「大口径レンズ風に、焦点は人物の目に固定し、焦平面から離れるほど背景が自然にぼけるように」
- Cost: high (post-processing). In gameplay it can hurt readability and motion comfort;
  prefer it for title screens, covers and cut-ins, and keep gameplay DOF off or very mild.

## Workflow (per technique, no exceptions)

1. Capture the **before** screenshot from a fixed camera.
2. Implement **one** technique only.
3. Capture the **after** screenshot from the same camera.
4. Measure FPS on the target device class before and after.
5. Keep, adjust or revert, and record which — with the numbers — in the return report.
   A technique that costs more than ~10% FPS needs a stated visual reason to stay.

## Selection rules for this user's titles

- Stylised titles (e.g. plush/toddler character designs) take the **material and air**
  techniques (PBR, Atmospheric Perspective, Volumetric Lighting) and skip the photoreal
  framing. The goal is a world with thickness, not a realistic world.
- Browser and mobile targets: apply in the order 4 → 2 → 1 → 3 → 5 (cheapest and safest
  first), stopping when the scene reads right or the FPS budget is hit.
- Paper/paper-craft scenes: PBR settings must keep the paper grain and fibre visible;
  a glossy "improved" paper is a regression, not an improvement.
