import { describe, expect, it } from 'vitest';
import { minifyGlsl, minifyThreeGlslInSource } from './minifyThreeGlsl';

describe('minifyGlsl', () => {
  it('strips single-line and block comments and collapses whitespace', () => {
    const input = `
      // leading comment
      /* block
         comment */
      vec3 /* inline */ color = vec3( 1.0, 0.5, 0.0 ); // trailing
      gl_FragColor = vec4( color, 1.0 );
    `;
    expect(minifyGlsl(input)).toBe(
      'vec3 color=vec3(1.0,0.5,0.0);gl_FragColor=vec4(color,1.0);',
    );
  });

  it('keeps preprocessor directives on their own lines and preserves macro spacing', () => {
    const input = `
      #include <common>
      #define FOO (a + b)
      #ifdef USE_MAP
        vec4 tex = texture2D( map, vUv );
      #endif
    `;
    expect(minifyGlsl(input)).toBe(
      '#include <common>\n#define FOO (a + b)\n#ifdef USE_MAP\nvec4 tex=texture2D(map,vUv);\n#endif',
    );
  });

  it('does not merge adjacent operator characters into different tokens', () => {
    expect(minifyGlsl('float x = a + + b;\nfloat y = a - - b;')).toBe(
      'float x=a+ +b;float y=a- -b;',
    );
  });

  it('preserves word boundaries across newlines', () => {
    expect(minifyGlsl('return\nvalue;')).toBe('return value;');
  });
});

describe('minifyThreeGlslInSource', () => {
  it('minifies Three.js shader chunk declarations and leaves non-GLSL strings alone', () => {
    const input = [
      'var non_glsl = "hello world";',
      'var alphahash_fragment = "#ifdef USE_ALPHAHASH\\n\\tif ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;\\n#endif";',
      'const vertex$9 = "void main() {\\n\\tgl_Position = vec4( position, 1.0 );\\n}";',
      'const vertex = "void main() {\\n\\tgl_Position = vec4( position, 1.0 );\\n}";',
      'const ShaderChunk = {',
      '\tmeshlambert_vert: vertex$9,',
      '};',
    ].join('\n');

    const output = minifyThreeGlslInSource(input);
    expect(output).toContain('var non_glsl = "hello world";');
    expect(output).toContain(
      'var alphahash_fragment = "#ifdef USE_ALPHAHASH\\nif(diffuseColor.a<getAlphaHashThreshold(vPosition))discard;\\n#endif";',
    );
    expect(output).toContain('const vertex$9 = "";');
    expect(output).toContain(
      'const vertex = "void main(){gl_Position=vec4(position,1.0);}";',
    );
  });
});
