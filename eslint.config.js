import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'dev-dist/**/*', 'node_modules/**/*', 'public/assets/aistudio/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
