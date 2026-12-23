import { useEffect, useState } from 'react';
import { CHARACTERS as BUNDLED_CHARACTERS, CHARACTER_SVG_MAP as BUNDLED_SVG_MAP } from '../data/registry';
import type { CharacterDefinition } from '../types/domain';

export interface DynamicCharactersResult {
  characters: CharacterDefinition[];
  svgMap: Record<string, string>;
}

/**
 * Dynamically loads `/assets/characters/manifest.json` and any new `.svg` files
 * at runtime so editing manifest.json or dropping a new SVG shows up immediately
 * on page refresh without rebuilding, with seamless fallback to bundled defaults.
 */
export function useCharacters(): DynamicCharactersResult {
  const [characters, setCharacters] = useState<CharacterDefinition[]>(BUNDLED_CHARACTERS);
  const [svgMap, setSvgMap] = useState<Record<string, string>>(BUNDLED_SVG_MAP);

  useEffect(() => {
    let active = true;

    async function loadRuntimeCharacters() {
      try {
        const res = await fetch(`./assets/characters/manifest.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const parsed = (await res.json()) as CharacterDefinition[];
        if (!Array.isArray(parsed) || parsed.length === 0) return;

        const nextSvgMap: Record<string, string> = { ...BUNDLED_SVG_MAP };

        await Promise.all(
          parsed.map(async (char) => {
            if (!char.id || !char.svg_file) return;
            // Reuse bundled SVG by file match first if available, or fetch live SVG
            try {
              const svgRes = await fetch(`./assets/characters/${encodeURIComponent(char.svg_file)}?t=${Date.now()}`, {
                cache: 'no-store',
              });
              if (svgRes.ok) {
                const svgText = await svgRes.text();
                if (svgText.includes('<svg')) {
                  nextSvgMap[char.id] = svgText;
                  return;
                }
              }
            } catch {
              // Fallback below
            }
            if (!nextSvgMap[char.id]) {
              const byFile = BUNDLED_CHARACTERS.find((b) => b.svg_file === char.svg_file);
              if (byFile && BUNDLED_SVG_MAP[byFile.id]) {
                nextSvgMap[char.id] = BUNDLED_SVG_MAP[byFile.id];
              }
            }
          })
        );

        if (active) {
          setCharacters(parsed);
          setSvgMap(nextSvgMap);
        }
      } catch {
        // Offline or non-HTTP environment: keep bundled defaults
      }
    }

    loadRuntimeCharacters();
    return () => {
      active = false;
    };
  }, []);

  return { characters, svgMap };
}
