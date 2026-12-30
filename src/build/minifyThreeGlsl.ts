import type { Plugin } from 'vite';

const OP_CHAR = /[+\-*/=<>!&|^%~]/;
const IDENT_CHAR = /[\w$]/;

/**
 * Minifies a GLSL shader string by stripping comments and redundant whitespace
 * while preserving preprocessor directives (`#...`) on their own lines and
 * preventing adjacent operators or identifiers from merging.
 */
export function minifyGlsl(source: string): string {
  const withoutBlockComments = source.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const lines = withoutBlockComments.split(/\r?\n/);
  const result: string[] = [];
  let prevWasDirective = false;
  let inDirectiveContinuation = false;

  for (let raw of lines) {
    const slashIdx = raw.indexOf('//');
    if (slashIdx !== -1) {
      raw = raw.slice(0, slashIdx);
    }

    const line = raw.replace(/[ \t]+/g, ' ').trim();
    if (!line) {
      if (inDirectiveContinuation) {
        result.push('\n');
        inDirectiveContinuation = false;
        prevWasDirective = true;
      }
      continue;
    }

    if (inDirectiveContinuation || line.startsWith('#')) {
      if (result.length > 0 && !prevWasDirective) {
        result.push('\n');
      }
      result.push(line, '\n');
      inDirectiveContinuation = line.endsWith('\\');
      prevWasDirective = true;
      continue;
    }

    const compact = line
      .replace(/ *([;{}()[\],?:]) */g, '$1')
      .replace(/(?<![+\-*/=<>!&|^%~]) ([+\-*/=<>!&|^%~])/g, '$1')
      .replace(/([+\-*/=<>!&|^%~]) (?![+\-*/=<>!&|^%~])/g, '$1');

    if (result.length > 0 && !prevWasDirective) {
      const last = result[result.length - 1];
      const lc = last[last.length - 1];
      const fc = compact[0];
      if (
        (IDENT_CHAR.test(lc) && IDENT_CHAR.test(fc)) ||
        (OP_CHAR.test(lc) && OP_CHAR.test(fc))
      ) {
        result.push(' ');
      }
    }

    result.push(compact);
    prevWasDirective = false;
  }

  return result.join('').trim();
}

const THREE_SHADER_DECL_RE = /^((?:var|const) ([\w$]+) = )("(?:[^"\\]|\\.)*")(;)$/gm;
const SHADER_CHUNK_MAP_RE = /const ShaderChunk = \{([\s\S]*?)\n\};/;

const UNUSED_SHADER_CHUNK_KEYS = new Set([
  'meshlambert_vert',
  'meshlambert_frag',
  'lights_lambert_fragment',
  'lights_lambert_pars_fragment',
  'meshphong_vert',
  'meshphong_frag',
  'lights_phong_fragment',
  'lights_phong_pars_fragment',
  'meshtoon_vert',
  'meshtoon_frag',
  'lights_toon_fragment',
  'lights_toon_pars_fragment',
  'gradientmap_pars_fragment',
  'meshmatcap_vert',
  'meshmatcap_frag',
  'points_vert',
  'points_frag',
  'linedashed_vert',
  'linedashed_frag',
  'meshnormal_vert',
  'meshnormal_frag',
  'sprite_vert',
  'sprite_frag',
  'backgroundCube_vert',
  'backgroundCube_frag',
  'cube_vert',
  'cube_frag',
  'equirect_vert',
  'equirect_frag',
  'distanceRGBA_vert',
  'distanceRGBA_frag',
  'shadow_vert',
  'shadow_frag',
]);

function findUnusedShaderVars(code: string): Set<string> {
  const unusedVars = new Set<string>();
  const match = SHADER_CHUNK_MAP_RE.exec(code);
  if (!match) return unusedVars;
  for (const line of match[1].split('\n')) {
    const entry = line.trim().match(/^(\w+):\s*([\w$]+),?$/);
    if (entry && UNUSED_SHADER_CHUNK_KEYS.has(entry[1])) {
      unusedVars.add(entry[2]);
    }
  }
  return unusedVars;
}

function isLikelyGlsl(value: string): boolean {
  return (
    value.includes('#include <') ||
    value.includes('#ifdef ') ||
    value.includes('#if ') ||
    value.includes('#define ') ||
    value.includes('void main') ||
    value.includes('gl_Position') ||
    value.includes('gl_FragColor') ||
    (value.includes('\n') && (value.includes('vec') || value.includes('float ') || value.includes('uniform ')))
  );
}

/**
 * Minifies Three.js top-level GLSL shader chunk string literals in `three.module.js`
 * and stubs out ShaderLib/ShaderChunk entries for material types unused by the app.
 */
export function minifyThreeGlslInSource(code: string): string {
  const unusedVars = findUnusedShaderVars(code);
  return code.replace(
    THREE_SHADER_DECL_RE,
    (full, prefix: string, varName: string, literal: string, suffix: string) => {
      if (unusedVars.has(varName)) {
        return `${prefix}""${suffix}`;
      }
      const parsed: unknown = JSON.parse(literal);
      if (typeof parsed !== 'string' || !isLikelyGlsl(parsed)) {
        return full;
      }
      const minified = minifyGlsl(parsed);
      return `${prefix}${JSON.stringify(minified)}${suffix}`;
    },
  );
}

/**
 * Vite plugin that minifies Three.js built-in GLSL shader chunks and stubs unused shaders during production builds.
 */
export function minifyThreeGlslPlugin(): Plugin {
  return {
    name: 'minify-three-glsl',
    apply: 'build',
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, '/').split('?', 1)[0];
      if (!normalizedId.endsWith('/node_modules/three/build/three.module.js')) {
        return null;
      }
      const transformed = minifyThreeGlslInSource(code);
      if (transformed === code) {
        return null;
      }
      return {
        code: transformed,
        map: null,
      };
    },
  };
}
