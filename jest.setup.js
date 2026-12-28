/**
 * Jest setup.
 *
 * AsyncStorage is a native module, so it has no implementation under jest.
 * The package ships an in-memory mock for exactly this; without it, importing
 * anything that reaches the settings store fails at require time.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// expo-font resolves real .ttf assets that jest has no transformer for, and
// the tests care about layout and copy, not about which face is loaded.
jest.mock('expo-font', () => ({
  useFonts: () => [true, null],
  loadAsync: jest.fn(),
  isLoaded: () => true,
}));
