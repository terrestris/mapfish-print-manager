module.exports = {
  moduleFileExtensions: [
    'js',
    'ts'
  ],
  transformIgnorePatterns: [
    'node_modules/(?!ol|color-[^/]+/.*|rbush|quickselect)'
  ],
  setupFiles: [
    '<rootDir>/spec/jest/setup.js'
  ],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  modulePathIgnorePatterns: [
    '<rootDir>/build/',
    '<rootDir>/dist/'
  ],
  collectCoverageFrom: [
    'src/**/*.{ts,js}',
    '!src/config/**/*.{ts,js}',
    '!src/**/*.d.ts',
    '!src/index.ts',
  ],
  coverageReporters: ['json-summary', 'lcov', 'text'],
  coverageDirectory: '<rootDir>/coverage',
  testEnvironment: 'jsdom',
  testRegex: '/spec/.*\\.spec.(ts|js)$'
};
