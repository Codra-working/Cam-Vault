module.exports = {
  rootDir: '.',
  testEnvironment: 'node',
  testTimeout: 10000,

  transform: {
    '^.+\\.tsx?$': ['ts-jest', { useESM: false }],
    '[/\\\\]node_modules[/\\\\](?:@nestjs|node-av)[/\\\\].+\\.js$':
      require.resolve('./jest-deps.cjs'),
  },

  transformIgnorePatterns: [
    '[/\\\\]node_modules[/\\\\](?!(?:@nestjs|node-av)[/\\\\])',
  ],

  testPathIgnorePatterns: ['<rootDir>/dist/'],

  moduleNameMapper: {
    '^src/(.*)$': '<rootDir>/src/$1',
  },
};
