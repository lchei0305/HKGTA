# HKGTA assets

- `blender/hk-protagonist.blend` — protagonist source (Brian base, dark polo/jeans, 8 real hairstyles fitted from Mixamo characters, 22 GTA clips)
- `blender/build_mixamo_human.py` — builds a character GLB from a Mixamo character FBX + animation FBXs
- `blender/city-props.blend`, `blender/build_props.py` — PS2 street props
- `mixamo/manifest.json` — clip list and sources. Raw Mixamo FBX files are NOT in this repo (licensing); animations are embedded in the GLBs.
- `CUSTOMIZATION_PROMPT.md` — copy-paste prompt for Google AI Studio to build the GTA-style customization UI

Models live in `public/models/player/hk-protagonist.glb` and `public/models/pedestrians/hk-01.glb`..`hk-18.glb` (meshopt + WebP compressed).
