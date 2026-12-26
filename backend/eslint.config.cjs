const parser = require('@typescript-eslint/parser');
module.exports = [{
  files: ['src/**/*.ts', 'test/**/*.{cjs,mjs,ts}', 'scripts/**/*.cjs', 'workers/**/*.cjs'],
  languageOptions: { parser, ecmaVersion: 'latest' },
  rules: {
    'no-dupe-keys': 'error',
    'no-duplicate-case': 'error',
    'no-unreachable': 'error',
    'no-unsafe-finally': 'error',
    'no-async-promise-executor': 'error',
    'no-fallthrough': 'error',
    'no-cond-assign': ['error','except-parens'],
    'no-constant-binary-expression': 'error',
    'valid-typeof': 'error'
  }
}];
