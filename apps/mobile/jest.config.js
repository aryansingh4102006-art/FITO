/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // Reanimated 4 / Worklets: resolve their web implementations under Jest (no native runtime).
  resolver: 'react-native-reanimated/jest/resolver',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|react-native-svg|standard-navigation|@fito/.*)',
  ],
  moduleNameMapper: {
    // lucide's "react-native" entry is an .mjs ES module; Jest runs its CommonJS build instead.
    '^lucide-react-native$': require.resolve('lucide-react-native'), // Node "require" condition → CommonJS build
  },
};
